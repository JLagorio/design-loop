import { example as fixture } from '../discovery/examples.js'
import type { File, JSXElement, JSXOpeningElement, Node } from '@babel/types'
import type { Graph } from '../discovery/index.js'
import { parseSource, walk } from '../discovery/source.js'
import { inspectScript } from '../discovery/syntax.js'

type Site = {file:string, line:number}
type Finding = Site & {
  rule:string, severity:'warning'|'info'|'error', message:string,
  confidence:'high'|'medium'|'low', action:string, related?:Site[]
}
const library = /(?:^|\/)(?:components|ui|ui-kit|shared|primitives|design-system|@mui|@chakra-ui|@mantine|@radix-ui|antd|react-bootstrap)(?:\/|$)/i
const scope = (file:string) => /^(?:apps|packages)\/[^/]+\//.exec(file)?.[0] ?? ''
const key = (file:string, kind:string) => scope(file) + '#' + kind
const location = (file:string, node:Node): Site => ({file, line:node.loc?.start.line ?? 1})
const control = (name:string) => /^(?:Button|Input|TextInput|TextField|Select|Textarea|TextArea|Checkbox|Radio|Dialog)$/.test(name)
  ? name.replace(/^Text(?:Input|Field)$/, 'Input').replace('TextArea', 'Textarea') : ''

function attribute(el:JSXOpeningElement, name:string) {
  for (const attr of el.attributes) {
    if (attr.type !== 'JSXAttribute' || attr.name.name !== name) continue
    return attr.value?.type === 'JSXExpressionContainer' ? attr.value.expression : attr.value
  }
}
function literal(node:Node | null | undefined) {
  if (node?.type === 'StringLiteral') return node.value
  if (node?.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0]?.value.cooked ?? ''
  return ''
}

function native(el:JSXOpeningElement, tag:string) {
  if (tag === 'input') {
    const type = attribute(el, 'type')
    const value = type === undefined ? 'text' : literal(type).toLowerCase()
    if (/^(?:text|search|email|url|tel|password|number)$/.test(value)) return 'Input'
    if (value === 'checkbox') return 'Checkbox'
    if (value === 'radio') return 'Radio'
    return ''
  }
  return tag === 'button' ? 'Button' : tag === 'textarea' ? 'Textarea' :
    tag === 'select' ? 'Select' : tag === 'dialog' ? 'Dialog' : ''
}

// Only literal styling participates in fingerprints. The keys never leave the scan.
function styling(el:JSXOpeningElement, cssModules?:Set<string>) {
  const token = attribute(el, 'className') ?? attribute(el, 'class')
  const cssModule = token?.type === 'MemberExpression' && token.object.type === 'Identifier' &&
    cssModules?.has(token.object.name) && !token.computed && token.property.type === 'Identifier'
  const helper = token?.type === 'CallExpression' && token.callee.type === 'Identifier' &&
    /^(?:cn|clsx|classNames|twMerge)$/.test(token.callee.name)
  const literalClasses = helper ? token.arguments.map(literal).join(' ') : literal(token)
  const classes = literalClasses.trim().split(/\s+/).filter(Boolean).sort()
  const styles = attribute(el, 'style')
  const visual = new Set<string>()
  const props:string[] = []
  let partial = cssModule || (helper && token.arguments.some(arg => !literal(arg))) ||
    (!!token && !helper && !literal(token)) || (!!styles && styles.type !== 'ObjectExpression') ||
    el.attributes.some(attr => attr.type === 'JSXSpreadAttribute')
  for (const name of classes) {
    const family = /^(?:.*:)?!?(bg|text|border|ring|shadow|outline|rounded|font|p[trblxy]?)(?:-|$)/.exec(name)?.[1]
    if (family) visual.add(family[0] === 'p' ? 'padding' : family)
  }
  if (styles?.type === 'ObjectExpression') for (const item of styles.properties) {
    if (item.type !== 'ObjectProperty' || item.computed) { partial = true; continue }
    const name = item.key.type === 'Identifier' ? item.key.name : literal(item.key)
    if (!/^(?:background|color|border|boxShadow|outline|font|padding)/.test(name)) continue
    visual.add(name)
    const value = item.value.type === 'NumericLiteral' ? String(item.value.value) : literal(item.value)
    if (value) props.push([name, value].join('='))
    else partial = true
  }
  const signature = !partial && (classes.length || props.length) ? JSON.stringify([classes, props.sort()]) : ''
  const named = classes.some(name => /(?:^|[-_])(?:btn|button|input|select|textarea|checkbox|radio|dialog)(?:[-_]|$)/i.test(name))
  return {signature, styled: visual.size >= 2 || named || !!cssModule}
}

function pattern(el:JSXElement, tag:string) {
  if (!/^(?:article|aside|section|div|header|footer|form|fieldset|li|label)$/.test(tag)) return ''
  const children:string[] = []
  for (const child of el.children) {
    if (child.type !== 'JSXElement') continue
    const name = child.openingElement.name
    if (name.type !== 'JSXIdentifier' || !/^[a-z]/.test(name.name)) return ''
    children.push(name.name)
    if (children.length > 10) return ''
  }
  if (new Set(children).size < 2) return ''
  const {signature} = styling(el.openingElement)
  return signature && JSON.stringify([tag, children, signature])
}

function imports(ast:File) {
  const aliases = new Map<string,string>()
  const cssModules = new Set<string>()
  for (const decl of ast.program.body) {
    if (decl.type !== 'ImportDeclaration' || decl.importKind === 'type') continue
    if (/\.module\.s?css$/.test(decl.source.value)) {
      for (const spec of decl.specifiers) if (spec.type !== 'ImportSpecifier') cssModules.add(spec.local.name)
      continue
    }
    if (!library.test(decl.source.value)) continue
    for (const spec of decl.specifiers) {
      if (spec.type === 'ImportSpecifier' && spec.importKind === 'type') continue
      const name = spec.type === 'ImportNamespaceSpecifier' ? '*' :
        spec.type === 'ImportSpecifier' ? (spec.imported.type === 'Identifier' ? spec.imported.name : spec.imported.value) :
          control(decl.source.value.split('/').pop()!) || spec.local.name
      aliases.set(spec.local.name, name === '*' ? '*' : control(name))
    }
  }
  return {aliases, cssModules}
}

function append<T>(bucket:Map<string,T[]>, id:string, entry:T) {
  const items = bucket.get(id)
  if (items) items.push(entry)
  else bucket.set(id, [entry])
}

export function analyzeComponents(files:Map<string,string>, graph:Pick<Graph,'nodes'|'edges'>) {
  const findings:Finding[] = []
  const limits = new Set<string>()
  const stats = {components:0, sharedControls:0, nativeControls:0, styledNativeControls:0,
    reuseCandidates:0, competingControls:0, repeatedPatterns:0}
  const shared = new Map<string,Site>()
  const definitions = new Set<string>()
  const ranked = new Map<string,number>()
  function consider(id:string, site:Site, rendered:boolean) {
    const score = (/(?:^|\/)(?:ui|primitives|design-system|ui-kit)\//i.test(site.file) ? 2 : 0) + (rendered ? 1 : 0)
    if (score <= (ranked.get(id) ?? -1)) return
    ranked.set(id, score)
    shared.set(id, site)
  }
  const observed = new Map<string,Site>()
  const candidates: {kind:string, signature:string, site:Site, direct:boolean}[] = []
  const patterns = new Map<string,Site[]>()
  const rendered = new Map<string,string[]>()
  // A local render in a components directory does not make a private helper reusable.
  const publicLabels = new Map<string,Set<string>>()
  function exportedControl(file:string, label:string) {
    if (!library.test(file)) return false
    if (!publicLabels.has(file)) {
      const source = files.get(file)
      let labels = new Set<string>()
      if (source) {
        try { labels = new Set(inspectScript(file, source).exports.values()) }
        catch { limits.add('Unable to verify component exports') }
      }
      publicLabels.set(file, labels)
    }
    return publicLabels.get(file)!.has(label)
  }
  for (const edge of graph.edges) {
    if (edge.kind === 'renders' && !fixture.test(edge.from)) append(rendered, edge.to, edge.from)
  }
  for (const node of graph.nodes) {
    if (node.kind !== 'component' || fixture.test(node.file)) continue
    stats.components++
    const kind = control(node.label)
    if (!kind) continue
    const site = {file:node.file, line:node.line}
    const consumers = rendered.get(node.id) ?? []
    const available = exportedControl(node.file, node.label)
    if (available) consider(key(node.file, kind), site, false)
    for (const from of consumers) if (from !== node.file) consider(key(from, kind), site, true)
    if (available || consumers.some(file => file !== node.file)) definitions.add(node.file + '#' + kind)
  }

  let elements = 0
  for (const file of [...files.keys()].sort()) {
    const source = files.get(file)!
    if (fixture.test(file) || !/\.[mc]?(?:jsx?|tsx)$/i.test(file) || !source.includes('<')) continue
    let ast
    try { ast = parseSource(file, source) }
    catch { limits.add('Component analysis skipped unsupported JSX syntax'); continue }
    const {aliases, cssModules} = imports(ast)
    const owners = new WeakMap<Node,string>()
    walk(ast.program, (node, parent) => {
      if (elements >= 50000) return
      let owner = parent && owners.get(parent)
      if (node.type === 'FunctionDeclaration') owner = node.id?.name
      if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier') owner = node.id.name
      if (owner) owners.set(node, owner)
      if (node.type !== 'JSXElement') return
      elements++
      const el = node.openingElement
      const site = location(file, el)
      const name = el.name
      if (name.type === 'JSXMemberExpression' && name.object.type === 'JSXIdentifier' && aliases.get(name.object.name) === '*') {
        const kind = control(name.property.name)
        if (kind) observed.set(key(file, kind), site)
        return
      }
      if (name.type !== 'JSXIdentifier') return
      const tag = name.name
      if (/^[A-Z]/.test(tag)) {
        const kind = aliases.get(tag)
        if (kind && kind !== '*') observed.set(key(file, kind), site)
        return
      }
      const kind = native(el, tag)
      if (!kind) {
        const shape = pattern(node, tag)
        if (shape) append(patterns, key(file, shape), site)
        return
      }
      stats.nativeControls++
      const {styled, signature} = styling(el, cssModules)
      if (!styled) return
      stats.styledNativeControls++
      const direct = !!owner?.endsWith(kind) && (parent?.type === 'ArrowFunctionExpression' || parent?.type === 'ReturnStatement')
      if (definitions.has(file + '#' + kind)) {
        const provider = shared.get(key(file, kind))
        if (!direct || !provider || provider.file === file) return
      }
      candidates.push({kind, signature, site, direct})
    })
    if (elements >= 50000) { limits.add('Component scan reached 50000 JSX elements'); break }
  }

  for (const [id, site] of observed) if (!shared.has(id)) shared.set(id, site)
  stats.sharedControls = shared.size
  const repeats = new Map<string,Site[]>()
  const competitors = new Map<string,Site[]>()
  function report(finding:Finding) {
    if (findings.length < 250) findings.push(finding)
    else limits.add('Component findings limited to 250 groups')
  }
  for (const {site, kind, signature, direct} of candidates) {
    const id = key(site.file, kind)
    const provider = shared.get(id)
    if (!provider) {
      if (direct) append(competitors, id, site)
      else if (signature) append(repeats, id + '#' + signature, site)
      continue
    }
    stats.reuseCandidates++
    if (direct) stats.competingControls++
    report({...site, rule:direct ? 'competing-control' : 'shared-control-bypass',
      severity:'warning', confidence:'medium', related:[provider],
      message:direct ? 'A local component rebuilds a styled native control alongside a shared ' + kind + ' candidate.' :
        'Custom styling on a native control overlaps an observed ' + kind + ' candidate.',
      action:'Compare behavior, focus, disabled and error states against the related site. Reuse or extend the shared control where contracts match.'})
  }
  function grouped(groups:Map<string,Site[]>, rule:string, message:string, minimum:number) {
    for (const sites of groups.values()) {
      if (sites.length < minimum) continue
      const related = new Map<string,Site>()
      for (const site of sites) {
        if (site.file !== sites[0].file && !related.has(site.file)) related.set(site.file, site)
        if (related.size >= 5) break
      }
      if (!related.size) continue
      if (rule === 'repeated-jsx') stats.repeatedPatterns++
      else {
        stats.reuseCandidates += sites.length
        if (rule === 'competing-control') stats.competingControls += sites.length
      }
      report({...sites[0], rule, severity:'info', confidence:'medium', related:[...related.values()],
        message:sites.length + message,
        action:'Compare interaction states and layout across the related files. Extract a shared variant only where behavior and intent match.'})
    }
  }
  grouped(competitors, 'competing-control', ' local components each implement a styled control of the same kind.', 2)
  grouped(repeats, 'repeated-control', ' native controls repeat the same styling signature across files.', 2)
  grouped(patterns, 'repeated-jsx', ' styled containers repeat the same direct child tags across files.', 3)
  return {stats, findings, limits:[...limits].sort()}
}
