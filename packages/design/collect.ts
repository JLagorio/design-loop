import type { JSXAttribute, JSXOpeningElement, Node } from '@babel/types'
import { parse } from 'postcss'
import { parseSource, walk } from '../discovery/source.js'

export type Site = { file: string, line: number }
export type Finding = Site & { rule: string, severity: 'warning' | 'error' | 'info', message: string }
export type Report = (site: Site, rule: string, message: string, severity?: Finding['severity']) => void
export type Style = Site & { prop: string, value: string, important?: boolean }
export type Block = Site & { selector: string | null, topLevel: boolean, styles: Style[] }

const property = (name: string) => name.startsWith('--') ? name : name.toLowerCase()

export function cssBlocks(file: string, source: string, add: (block: Block) => void) {
  // Never ask PostCSS to follow sourceMappingURL or use a project's plugins.
  const root = parse(source, { map: false, from: undefined })
  root.walk(rule => {
    if ((rule.type !== 'rule' && rule.type !== 'atrule') || !rule.nodes) return
    const styles: Style[] = []
    for (const node of rule.nodes) {
      if (node.type !== 'decl') continue
      // Capture tokens directly inside e.g. @theme without assuming a plugin
      // has compiled them to :root, or treating @font-face as a visual style.
      if (rule.type === 'atrule' && !node.prop.startsWith('--')) continue
      styles.push({
        file, line: node.source?.start?.line ?? 1,
        prop: property(node.prop), value: node.value.trim(), important: node.important
      })
    }
    if (styles.length) add({
      file, line: rule.source?.start?.line ?? 1,
      selector: rule.type === 'rule' ? rule.selector : null,
      topLevel: rule.type === 'rule' && rule.parent === root, styles
    })
  })
}

function literal(node: Node | null | undefined): string | number | undefined {
  if (node?.type === 'StringLiteral' || node?.type === 'NumericLiteral') return node.value
  if (node?.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0]?.value.cooked ?? undefined
  if (node?.type === 'UnaryExpression' && node.operator === '-' && node.argument.type === 'NumericLiteral')
    return -node.argument.value
}

function expression(attr: JSXAttribute | undefined) {
  return attr?.value?.type === 'JSXExpressionContainer' ? attr.value.expression : attr?.value
}

function active(attr: JSXAttribute | undefined) {
  if (!attr) return false
  const node = expression(attr)
  return node?.type !== 'NullLiteral' && !(node?.type === 'BooleanLiteral' && !node.value) &&
    !(node?.type === 'Identifier' && node.name === 'undefined')
}

function inlineStyle(file: string, attr: JSXAttribute, add: (block: Block) => void) {
  const value = expression(attr)
  if (value?.type !== 'ObjectExpression') return
  const styles: Style[] = []
  for (const item of value.properties) {
    // Spreads and dynamic keys may override anything in the object.
    if (item.type !== 'ObjectProperty' || item.computed) return
    const key = item.key.type === 'Identifier' ? item.key.name : literal(item.key)
    if (typeof key !== 'string') return
    const prop = key.startsWith('--') ? key : key.replace(/[A-Z]/g, ch => '-' + ch.toLowerCase())
    const raw = literal(item.value)
    const unit = typeof raw === 'number' && /^(?:margin|padding|(?:row-|column-)?gap|font-size|border-radius|outline-width)/.test(prop)
      ? 'px' : ''
    // Keep an unknown value as a barrier to resolving earlier declarations.
    styles.push({ file, line: item.loc?.start.line ?? 1, prop, value: raw === undefined ? '' : String(raw).trim() + unit })
  }
  if (styles.length) add({ file, line: attr.loc?.start.line ?? 1, selector: null, topLevel: false, styles })
}

function inspectElement(file: string, el: JSXOpeningElement, add: (block: Block) => void, report: Report) {
  if (el.name.type !== 'JSXIdentifier' || !/^[a-z]/.test(el.name.name)) return
  const name = el.name.name
  const attrs = new Map<string, JSXAttribute>()
  for (const attr of el.attributes) {
    if (attr.type === 'JSXSpreadAttribute') return
    if (attr.name.type === 'JSXIdentifier') attrs.set(attr.name.name, attr)
  }
  const style = attrs.get('style')
  if (style) inlineStyle(file, style, add)
  const tab = literal(expression(attrs.get('tabIndex')))
  const site = { file, line: el.loc?.start.line ?? 1 }
  if (Number(tab) > 0)
    report(site, 'tab-order', 'Positive tabIndex can move focus out of reading order. Check keyboard navigation.')
  if (!/^(div|span|li|p|section|article|a)$/.test(name) || !active(attrs.get('onClick'))) return
  if (name === 'a' && active(attrs.get('href'))) return
  const role = literal(expression(attrs.get('role')))
  const keyboard = active(attrs.get('onKeyDown')) || active(attrs.get('onKeyUp'))
  if (keyboard && Number(tab) === 0 && typeof role === 'string' &&
      /^(button|link|checkbox|radio|switch|menuitem|option|tab|treeitem)$/.test(role)) return
  report(site, 'clickable', 'Click handler on <' + name + '> without clear keyboard semantics. Check whether a button or link fits.')
}

export function jsxBlocks(file: string, source: string, add: (block: Block) => void, report: Report) {
  let found = false
  walk(parseSource(file, source), node => {
    if (node.type === 'JSXOpeningElement') inspectElement(file, node, add, report)
    if (node.type !== 'JSXElement' && node.type !== 'JSXFragment') return
    found = true
    // Sibling headings only. Separate components and conditional branches do
    // not imply a rendered sequence.
    let last = 0
    for (const child of node.children) {
      if (child.type === 'JSXText') continue
      if (child.type !== 'JSXElement') { last = 0; continue }
      const name = child.openingElement.name
      const level = name.type === 'JSXIdentifier' && /^h[1-6]$/.test(name.name) ? Number(name.name[1]) : 0
      if (last && level > last + 1)
        report({ file, line: child.loc?.start.line ?? 1 }, 'heading-order',
          'Sibling headings jump from h' + last + ' to h' + level + '. Verify the rendered outline.', 'info')
      last = level
    }
  })
  return found
}
