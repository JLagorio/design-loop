import { detached, fingerprint } from '../design/fingerprint.js'
import { example } from '../discovery/examples.js'
import type { Node, ObjectExpression } from '@babel/types'
import { cssBlocks, type Block, type Site, type Style } from '../design/collect.js'
import { color, effective } from '../design/color.js'
import { resolveFile, type Graph } from '../discovery/index.js'
import { parseSource, walk } from '../discovery/source.js'

export type StyleFinding = Site & {
  rule: string
  severity: 'warning' | 'info' | 'error'
  confidence: 'high' | 'medium' | 'low'
  message: string
  action: string
  related?: Site[]
}

const shared = /(?:^|\/)(?:ui|ui-kit|components|shared|design-system|primitives)(?:\/|$)/i
const scope = (file: string) => /^(?:apps|packages|clients|libs)\/[^/]+\//.exec(file)?.[0] ?? ''
const uiLibrary = /^(?:@mui\/material|@chakra-ui\/react|@mantine\/core|@radix-ui\/[^/]+|antd)(?:\/|$)/
const vendor = /^\.(?:Mui[A-Z]\w*-root|ant-[a-z-]+|chakra-[a-z-]+|mantine-[A-Z]\w*-root)$/
const visual = /^(?:color|background(?:-color)?|border(?:-[\w-]+)?|(?:padding|margin)(?:-[\w-]+)?|(?:row-|column-)?gap|font(?:-size|-weight|-family)?|letter-spacing|line-height|box-shadow)$/
const length = /^(-?(?:\d+\.)?\d+|-?\.\d+)(px|rem|em)$/i

// Only compare whole literals. An expression or shorthand may encode a
// relationship which is lost by splitting out individual numbers.
function canonical(value: string) {
  const match = value.length <= 32 && length.exec(value)
  if (match && Number(match[1]) !== 0) return Number(match[1]) + match[2].toLowerCase()
  return color(value)
}

function scaleKey({prop, value}: Style) {
  const literal = canonical(value)
  if (!literal) return
  if (literal.startsWith('#')) return 'color:' + literal
  if (prop.endsWith('radius')) return 'radius:' + literal
  if (/^(?:padding|margin)|gap$/.test(prop)) return 'spacing:' + literal
  if (/^(?:font-size|line-height|letter-spacing)$/.test(prop)) return 'type:' + literal
}

function literal(node: Node | undefined | null) {
  if (node?.type === 'StringLiteral' || node?.type === 'NumericLiteral') return node.value
  if (node?.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0]?.value.cooked ?? undefined
  if (node?.type === 'UnaryExpression' && node.operator === '-' && node.argument.type === 'NumericLiteral')
    return -node.argument.value
}

function inline(node: ObjectExpression) {
  const properties = new Map<string, string | number>()
  for (const item of node.properties) {
    if (item.type !== 'ObjectProperty' || item.computed) return
    const key = item.key.type === 'Identifier' ? item.key.name : literal(item.key)
    const value = literal(item.value)
    if (typeof key !== 'string' || value === undefined || properties.has(key)) return
    properties.set(key, value)
  }
  return properties
}

function arbitrary(value: string) {
  const keys = new Set<string>()
  for (const part of value.split(/\s+/)) {
    if (part.length > 160) continue
    const match = /(?:^|:)!?(p[trblxyse]?|m[trblxyse]?|gap(?:-[xy])?|rounded(?:-[trbl]{1,2})?|text|bg|border|leading|tracking)-\[([^\]]+)\]!?$/.exec(part)
    if (!match) continue
    const normalized = canonical(match[2])
    if (normalized) keys.add(match[1] + ':' + normalized)
  }
  return keys
}

// Retain only locations in the public report. In particular never interpolate
// selectors, property values, class names, import strings or parser diagnostics.
function site({file, line}: Site): Site { return {file, line} }

export function analyzeStyles(files: Map<string,string>, graph: Pick<Graph,'nodes'|'edges'|'resolution'>) {
  const stats = {cssFiles:0, jsxFiles:0, inlineObjects:0, repeatedInlineGroups:0,
    importantDeclarations:0, overrideCandidates:0, arbitraryUtilities:0, oneOffClusters:0, ignoredExamples:0}
  const limits = new Set<string>()
  const findings:StyleFinding[] = []
  const stylesheets:string[] = []
  const bases = new Map<string, {site: Site, styles: Map<string,{value:string, important?:boolean}>} | null>()
  const consumers = new Map<string, Set<string>>()
  const tokens = new Set<string>()
  const counts = new Map<string, number>()
  const repeated = new Map<string, Site[]>()
  const utilities = new Map<string, Site[]>()

  function emit(at: Site, rule: string, confidence: StyleFinding['confidence'], message: string,
    action: string, related: Site[] = []) {
    const severity = rule === 'style.important' || rule === 'style.override' ? 'warning' : 'info'
    findings.push({...site(at), rule, severity, confidence, message, action,
      ...(related.length ? {related} : {})})
  }

  function remember(index: Map<string, Site[]>, key: string, location: Site) {
    const items = index.get(key)
    if (items) items.push(location)
    else index.set(key, [location])
  }

  for (const {from,to,kind} of graph.edges) {
    if (kind !== 'imports' || !to.endsWith('.css') || example.test(from)) continue
    if (!consumers.has(to)) consumers.set(to, new Set())
    consumers.get(to)!.add(from)
  }

  function collectCSS(block: Block) {
    const prefix = scope(block.file)
    for (const style of block.styles) {
      if (style.prop.startsWith('--')) {
        const token = canonical(style.value)
        if (token) tokens.add(prefix + token)
      }
    }
    if (!block.selector) return
    block.styles = block.styles.filter(s => visual.test(s.prop))
    if (!block.styles.length) return
    for (const style of block.styles) {
      if (style.important) stats.importantDeclarations++
      const key = scaleKey(style)
      if (key) counts.set(prefix + key, (counts.get(prefix + key) ?? 0) + 1)
    }
    if (block.topLevel && /^\.[\w-]+$/.test(block.selector) && !block.file.endsWith('.module.css') &&
        (shared.test(block.file) || (consumers.get(block.file)?.size ?? 0) >= 2)) {
      // More than one plausible origin makes an override attribution unreliable.
      const key = fingerprint([prefix, block.selector])
      if (bases.has(key)) bases.set(key, null)
      else {
        const styles = new Map<string,{value:string, important?:boolean}>()
        for (const [name, style] of effective(block))
          styles.set(detached(name), {value:fingerprint(canonical(style.value) ?? style.value), important:style.important})
        bases.set(key, {site:site(block), styles})
      }
    }
  }

  function inspectCSS(block: Block) {
    const selector = block.selector
    if (!selector) return
    block.styles = block.styles.filter(s => visual.test(s.prop))
    if (!block.styles.length) return
    const important = new Set(block.styles.filter(s => s.important).map(s => s.prop))
    // Restrict comparisons to straight class/ID selectors. Pseudos, selector
    // lists, CSS modules and nested rules need more cascade context.
    const target = block.topLevel && !block.file.endsWith('.module.css') &&
      /^[.#][\w.#> -]+$/.test(selector) && selector.match(/\.[\w-]+$/)?.[0]
    if (target && target !== selector) {
      const base = bases.get(fingerprint([scope(block.file), target]))
      const changed = base && base.site.file !== block.file && [...effective(block).values()].some(s => {
        const b = base.styles.get(s.prop)
        if (!b || (b.important && !s.important)) return false
        return b.value !== fingerprint(canonical(s.value) ?? s.value)
      })
      if (changed || (vendor.test(target) && new Set(block.styles.map(s => s.prop)).size >= 2)) {
        stats.overrideCandidates++
        emit(block, 'style.override', changed ? 'medium' : 'low',
          changed ? 'A more specific selector restyles a property defined on a shared class.'
                  : 'A scoped selector restyles multiple properties on a library class.',
          'Check both rules in the rendered state. Prefer an existing variant or a documented theme slot.',
          changed ? [base.site] : [])
        return
      }
    }
    if (important.size >= 3) {
      emit(block, 'style.important', 'high', important.size + ' visual properties use !important in one rule.',
        'Inspect the winning declarations. Check layer order and variant support before removing overrides.')
      return
    }
    if (!block.topLevel) return
    const prefix = scope(block.file)
    const unique = new Set<string>()
    for (const style of block.styles) {
      const key = scaleKey(style)
      if (key && counts.get(prefix + key) === 1 && !tokens.has(prefix + canonical(style.value)!)) unique.add(key)
    }
    if (unique.size >= 3 && new Set([...unique].map(key => key.split(':')[0])).size >= 2) {
      stats.oneOffClusters++
      emit(block, 'style.one-off', 'low',
        unique.size + ' values across multiple design scales appear once in inspected CSS without matching custom properties.',
        'Compare spacing, type, radius and color with nearby components. Reuse tokens or document the intended exception.')
    }
  }

  function inspectJSX(file: string, source: string) {
    const tree = parseSource(file, source)
    const imported = new Set<string>()
    for (const node of tree.program.body) {
      if (node.type !== 'ImportDeclaration' || node.importKind === 'type') continue
      const target = resolveFile(files,file,node.source.value,graph.resolution)
      if (!(target ? shared.test(target) : uiLibrary.test(node.source.value) || shared.test(node.source.value))) continue
      for (const spec of node.specifiers) {
        if (spec.type === 'ImportSpecifier' && spec.importKind === 'type') continue
        imported.add(spec.local.name)
      }
    }
    let found = false
    walk(tree, node => {
      if (!found && (node.type === 'JSXOpeningElement' || node.type === 'JSXFragment')) {
        found = true
        stats.jsxFiles++
      }
      if (node.type !== 'JSXOpeningElement' || node.attributes.some(a => a.type === 'JSXSpreadAttribute')) return
      for (const attr of node.attributes) {
        if (attr.type !== 'JSXAttribute' || attr.name.type !== 'JSXIdentifier') continue
        const name = attr.name.name
        const value = attr.value?.type === 'JSXExpressionContainer' ? attr.value.expression : attr.value
        const at = {file, line:attr.loc?.start.line ?? 1}
        if (name === 'className' || name === 'class') {
          const raw = literal(value)
          if (typeof raw !== 'string') continue
          const keys = arbitrary(raw)
          stats.arbitraryUtilities += keys.size
          if (keys.size >= 2)
            emit(at, 'style.arbitrary', 'medium', keys.size + ' arbitrary design utilities occur on one element.',
              'Check for a matching utility scale or component variant before adding another custom value.')
          else for (const key of keys) remember(utilities, scope(file) + key, at)
        }
        if ((name !== 'style' && name !== 'sx') || value?.type !== 'ObjectExpression') continue
        const props = inline(value)
        if (!props) continue
        stats.inlineObjects++
        const count = [...props.keys()].filter(k => visual.test(k.replace(/[A-Z]/g, c => '-' + c.toLowerCase()))).length
        if (count < 3) continue
        if (count >= 4 && node.name.type === 'JSXIdentifier' && imported.has(node.name.name)) {
          stats.overrideCandidates++
          emit(at, 'style.component-override', 'medium',
            count + ' visual properties are set directly on an imported UI component.',
            'Compare the local treatment with supported variants, size props and theme defaults before extending the component.')
        }
        remember(repeated, fingerprint([scope(file), name, [...props].sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0)]), at)
      }
    })
  }

  for (const file of [...files.keys()].sort()) {
    if (example.test(file)) { stats.ignoredExamples++; continue }
    if (!/\.(?:css|[mc]?[jt]sx|[mc]?js|scss|vue|svelte|html)$/i.test(file)) continue
    const source = files.get(file)!
    try {
      if (/\.css$/i.test(file)) {
        cssBlocks(file, source, collectCSS)
        stylesheets.push(file)
        stats.cssFiles++
      } else if (/\.(?:[mc]?[jt]sx|[mc]?js)$/i.test(file) && source.includes('<')) inspectJSX(file, source)
      else if (/\.(?:scss|vue|svelte|html)$/i.test(file)) limits.add('Style reuse checks cover plain CSS and JSX only')
    } catch { limits.add('Some style sources could not be parsed') }
  }
  // The cascade and one-off counts must include later batches. Revisit each
  // stylesheet after collection without holding every parsed block in memory.
  for (const file of stylesheets) cssBlocks(file,files.get(file)!,inspectCSS)
  for (const sites of repeated.values()) {
    if (sites.length < 2) continue
    stats.repeatedInlineGroups++
    emit(sites[0], 'style.inline-repeat', 'high',
      'The same static inline styling appears on ' + sites.length + ' elements.',
      'Compare the cited states. If they share intent, extract a reusable variant or class.', sites.slice(1))
  }
  for (const sites of utilities.values()) {
    if (sites.length < 3) continue
    emit(sites[0], 'style.arbitrary', 'high',
      'The same arbitrary utility appears on ' + sites.length + ' elements.',
      'Check for an existing token or extend the shared utility scale if this value is intentional.', sites.slice(1))
  }
  findings.sort((a,b) => a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line || a.rule.localeCompare(b.rule))
  return {stats, findings, limits:[...limits].sort()}
}
