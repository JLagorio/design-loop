import { fingerprint } from '../design/fingerprint.js'
import { example as fixture } from '../discovery/examples.js'
import type { File, JSXElement, JSXOpeningElement, Node } from '@babel/types'
import { resolveFile, type Graph } from '../discovery/index.js'
import { parseSource, walk } from '../discovery/source.js'
import { inspectScript } from '../discovery/syntax.js'

type Site = {file:string, line:number}
type Finding = Site & {
  rule:string, severity:'warning'|'info'|'error', message:string,
  confidence:'high'|'medium'|'low', action:string, related?:Site[]
}
const library = /(?:^|\/)(?:components|ui|ui-kit|shared|primitives|design-system|@mui|@chakra-ui|@mantine|@radix-ui|antd|react-bootstrap)(?:\/|$)/i
const scope = (file:string) => /^(?:apps|packages|clients|libs)\/[^/]+\//.exec(file)?.[0] ?? ''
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
  const signature = !partial && (classes.length || props.length) ? fingerprint([classes, props.sort()]) : ''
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
  }
  if (new Set(children).size < 2) return ''
  const {signature} = styling(el.openingElement)
  return signature && fingerprint([tag, children, signature])
}

// A full-inset backdrop alone could be a loader or decorative layer. Require
// a named dialog component and an interactive child, and exclude delegation.
function dialogOverlay(node:JSXElement, aliases:Map<string,string>) {
  const el = node.openingElement
  const classes = literal(attribute(el,'className') ?? attribute(el,'class')).split(/\s+/)
  const styles = attribute(el,'style')
  const props = new Map<string,string>()
  if (styles?.type==='ObjectExpression') for (const item of styles.properties) {
    if (item.type!=='ObjectProperty' || item.computed) continue
    const name = item.key.type==='Identifier' ? item.key.name : literal(item.key)
    props.set(name,item.value.type==='NumericLiteral' ? String(item.value.value) : literal(item.value))
  }
  const positioned = [...classes,props.get('position')].some(value=>value==='absolute' || value==='fixed')
  const inset = classes.includes('inset-0') || props.get('inset')==='0'
  const backdrop = classes.some(name=>/^(?:bg|backdrop)-/.test(name)) ||
    props.get('background') || props.get('backgroundColor') || props.get('backdropFilter')
  if (!positioned || !inset || !backdrop) return false
  let action = false, delegated = false
  walk(node, child=>{
    if (child.type!=='JSXOpeningElement') return
    const name = child.name
    const tag = name.type==='JSXIdentifier' ? aliases.get(name.name) || name.name :
      name.type==='JSXMemberExpression' ? name.property.name : ''
    const namespace = name.type==='JSXMemberExpression' && name.object.type==='JSXIdentifier' ? name.object.name : ''
    if (tag==='dialog' || /(?:Dialog|Modal)$/.test(tag) || /(?:Dialog|Modal)$/.test(namespace)) delegated = true
    const handler = /^(?:button|Button)$/.test(tag) ? attribute(child,'onClick') : tag==='form' && attribute(child,'onSubmit')
    if (handler && /^(?:ArrowFunctionExpression|FunctionExpression|Identifier|MemberExpression)$/.test(handler.type) &&
      !(handler.type==='Identifier' && handler.name==='undefined')) action = true
  })
  return action && !delegated
}

function imports(ast:File, file:string, files:Map<string,string>, resolution?:Graph['resolution']) {
  const aliases = new Map<string,string>()
  const cssModules = new Set<string>()
  for (const decl of ast.program.body) {
    if (decl.type !== 'ImportDeclaration' || decl.importKind === 'type') continue
    if (/\.module\.s?css$/.test(decl.source.value)) {
      for (const spec of decl.specifiers) if (spec.type !== 'ImportSpecifier') cssModules.add(spec.local.name)
      continue
    }
    const target = resolveFile(files,file,decl.source.value,resolution)
    if (!library.test(target ?? decl.source.value)) continue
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

export function analyzeComponents(files:Map<string,string>, graph:Pick<Graph,'nodes'|'edges'|'resolution'>) {
  const limits = new Set<string>()
  const findings:Finding[] = []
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
  const overlays:Site[] = []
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
        try { labels = new Set([...inspectScript(file, source).exports.values()].filter(control)) }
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

  for (const file of [...files.keys()].sort()) {
    if (fixture.test(file) || !/\.[mc]?(?:jsx?|tsx)$/i.test(file)) continue
    const source = files.get(file)!
    if (!source.includes('<')) continue
    let ast
    try { ast = parseSource(file, source) }
    catch { limits.add('Component analysis skipped unsupported JSX syntax'); continue }
    const {aliases, cssModules} = imports(ast,file,files,graph.resolution)
    const owners = new WeakMap<Node,string>()
    walk(ast.program, (node, parent) => {
      let owner = parent && owners.get(parent)
      if (node.type === 'FunctionDeclaration') owner = node.id?.name
      if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier') owner = node.id.name
      if (owner) owners.set(node, owner)
      if (node.type !== 'JSXElement') return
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
        if ((tag==='div' || tag==='section') && owner && /(?:Dialog|Modal)$/.test(owner) &&
          (parent?.type==='ArrowFunctionExpression' || parent?.type==='ReturnStatement') &&
          !definitions.has(file+'#Dialog') && dialogOverlay(node,aliases)) overlays.push(site)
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
  }

  for (const [id, site] of observed) if (!shared.has(id)) shared.set(id, site)
  stats.sharedControls = shared.size
  for (const site of overlays) {
    const provider = shared.get(key(site.file,'Dialog'))
    if (!provider || provider.file===site.file) continue
    stats.reuseCandidates++
    stats.competingControls++
    findings.push({...site,rule:'competing-control',severity:'warning',confidence:'medium',related:[provider],
      message:'A custom interactive overlay may duplicate the shared Dialog.',
      action:'Compare both dialogs in a rendered preview. Verify Escape, initial focus, Tab containment and focus return before deciding whether to reuse the shared Dialog.'})
  }
  const repeats = new Map<string,Site[]>()
  const competitors = new Map<string,Site[]>()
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
    findings.push({...site, rule:direct ? 'competing-control' : 'shared-control-bypass',
      severity:'warning', confidence:'medium', related:[provider],
      message:direct ? 'A local component rebuilds a styled native control alongside a shared ' + kind + ' candidate.' :
        'Custom styling on a native control overlaps an observed ' + kind + ' candidate.',
      action:'Compare behavior, focus, disabled and error states against the related site. Reuse or extend the shared control where contracts match.'})
  }
  function grouped(groups:Map<string,Site[]>, rule:string, message:string, minimum:number) {
    for (const sites of groups.values()) {
      if (sites.length < minimum) continue
      if (!sites.some(site => site.file !== sites[0].file)) continue
      if (rule === 'repeated-jsx') stats.repeatedPatterns++
      else {
        stats.reuseCandidates += sites.length
        if (rule === 'competing-control') stats.competingControls += sites.length
      }
      findings.push({...sites[0], rule, severity:'info', confidence:'medium', related:sites.slice(1),
        message:sites.length + message,
        action:'Compare interaction states and layout across the related files. Extract a shared variant only where behavior and intent match.'})
    }
  }
  grouped(competitors, 'competing-control', ' local components each implement a styled control of the same kind.', 2)
  grouped(repeats, 'repeated-control', ' native controls repeat the same styling signature across files.', 2)
  grouped(patterns, 'repeated-jsx', ' styled containers repeat the same direct child tags across files.', 3)
  return {stats, findings, limits:[...limits].sort()}
}
