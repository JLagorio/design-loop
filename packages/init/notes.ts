import type { Snapshot } from '../core/index.js'
import { example } from '../discovery/examples.js'
import { sourceArea } from '../discovery/source.js'
import type { profile } from '../profile/index.js'
import { routeEntries } from './registries.js'
import type { Baseline, Finding } from './types.js'

type Site = {file:string, line:number}
type Node = Snapshot['nodes'][number]
type Route = ReturnType<typeof routeEntries>[number]

// Project names, paths and symbols are untrusted. Only the fixed links below
// may become Markdown links. Do not copy source lines or application text.
function code(value:string) {
  const tick = String.fromCharCode(96)
  const clean = value.replace(/[\x00-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g,' ')
    .replaceAll(tick,'ˋ').replaceAll('<','‹').replaceAll('>','›')
  return tick + clean + tick
}
const cite = ({file,line}:Site) => code(file+':'+line)
const symbol = (n:Node) => code(n.label)+' in '+cite(n)
const section = (title:string,body:string) => '## '+title+'\n\n'+body
const quantity = (n:number,item:string) => n+' '+item+(n===1?'':'s')
function list<T>(items:T[], render:(item:T)=>string, empty:string, limit=12) {
  if (!items.length) return empty
  const lines = items.slice(0,limit).map(item=>'- '+render(item))
  if (items.length>limit) lines.push('- '+(items.length-limit)+' additional entries omitted from this summary.')
  return lines.join('\n')
}

function grouped<T extends Site>(items:T[]) {
  const byFile = new Map<string,T[]>()
  for (const item of items) {
    const rows = byFile.get(item.file)
    if (rows) rows.push(item)
    else byFile.set(item.file,[item])
  }
  return byFile
}

// Keep a busy file or area from monopolizing the short lists.
function distributed<T extends Site>(items:T[], area:(file:string)=>string) {
  const seen = new Set<string>()
  const first:T[] = [], rest:T[] = []
  for (const item of items) {
    const key = area(item.file)
    if (seen.has(key)) rest.push(item)
    else { first.push(item); seen.add(key) }
  }
  return first.concat(rest)
}

function checkFor(signals:Node[]) {
  if (signals.some(s=>s.label==='onSubmit')) return 'Interrupt submission and confirm that recovery preserves edits without double submission.'
  if (signals.some(s=>s.label==='onChange')) return 'Change a value and check validation, cancellation and restoration.'
  if (signals.some(s=>s.label==='onClick')) return 'Compare pointer and keyboard activation, including focus after the action.'
  return 'Confirm the entry point, intended outcome and way back after an interruption.'
}

export function notes(data:Baseline, snapshot:Snapshot, project:ReturnType<typeof profile>,
  files:Map<string,string>):Record<string,string> {
  const areas = data.areas ?? []
  const areaByFile = new Map<string,string>()
  for (const a of areas) for (const f of a.representatives) areaByFile.set(f,a.id)
  for (const f of data.findings) if (f.area) areaByFile.set(f.file,f.area)
  const area = (file:string)=>areaByFile.get(file) ?? sourceArea(file)
  const production = snapshot.nodes.filter(n=>!example.test(n.file))
  const byId = new Map(production.map(n=>[n.id,n]))
  const byFile = grouped(production)
  const routes = distributed(routeEntries(snapshot,files),area)
  const routesByFile = grouped(routes)
  const components = production.filter(n=>n.kind==='component')
  const models = distributed(production.filter(n=>n.kind==='model'),area)
  const signals = production.filter(n=>n.kind==='state')
  const rendered = new Map<string,Node[]>(), consumers = new Map<string,string[]>()
  const imports = new Map<string,Set<string>>()
  for (const edge of snapshot.edges) {
    const target = byId.get(edge.to), from = byId.get(edge.from)
    if (!target || !from) continue
    if (edge.kind==='renders' && target.kind==='component') {
      if (!rendered.has(from.file)) rendered.set(from.file,[])
      rendered.get(from.file)!.push(target)
      if (!consumers.has(target.id)) consumers.set(target.id,[])
      consumers.get(target.id)!.push(from.file)
    }
    if (edge.kind==='imports' && from.file!==target.file && edge.to===target.file) {
      if (!imports.has(target.file)) imports.set(target.file,new Set())
      imports.get(target.file)!.add(from.file)
    }
  }
  const ranked = components.filter(n=>consumers.has(n.id))
    .sort((a,b)=>consumers.get(b.id)!.length-consumers.get(a.id)!.length)
  const sharedModules = [...imports].sort((a,b)=>b[1].size-a[1].size)
  const findings = data.findings.filter(f=>!example.test(f.file))
  const issue = (f:Finding)=>code(f.rule)+' at '+cite(f)+(f.related?.length?' · Related site '+cite(f.related[0]):'')+' · '+f.action
  const names = (items:string[])=>items.slice(0,8).map(code).join(', ')+(items.length>8?' and '+(items.length-8)+' more':'')
  const scope = data.coverageDetail
  const extent = scope
    ? scope.scannedFiles+' of '+scope.eligibleFiles+' enumerated source files inspected'+(scope.enumerationComplete?'.':'. Enumeration was incomplete.')
    : quantity(data.counts.files,'source file')+' inspected.'
  const caution = data.limits.length?' Review [coverage limits](audits/coverage.json) before drawing conclusions.':''
  const page = (title:string,...parts:string[])=>[
    '# '+title,
    'Static observations · '+code(data.digest.slice(0,12))+' · '+extent+caution,
    ...parts
  ].join('\n\n')+'\n'

  // A route and an event in the same file are useful leads. There is no
  // evidence here that a specific control triggers a particular route.
  const candidates = new Set<string>()
  for (const a of areas) {
    const file = a.representatives.find(f=>routesByFile.has(f) ||
      byFile.get(f)?.some(n=>n.kind==='state'||n.kind==='component'))
    if (file) candidates.add(file)
  }
  for (const s of [...routes,...signals,...components]) candidates.add(s.file)
  // Preserve the planner's workspace order within each group. A shared
  // primitive alone is a weak lead for a user task when screens are known.
  const score = (file:string) => routesByFile.has(file) ? 0 :
    /(?:^|\/)(?:ui|shared|primitives|design-system)\//i.test(file) ? 3 :
    byFile.get(file)?.some(n=>n.kind==='state') ? 1 : 2
  const workflows = distributed([...candidates].map(file=>({file,line:1,score:score(file)}))
    .sort((a,b)=>a.score-b.score),area)
  function workflow({file}:Site) {
    const nodes = byFile.get(file) ?? []
    const paths = routesByFile.get(file) ?? []
    const route = paths[0]
    const view = nodes.find(n=>n.kind==='component')
    const state = nodes.filter(n=>n.kind==='state')
    const anchor = paths.length>1 ? quantity(paths.length,'route candidate')+' in '+code(file) :
      route ? code(route.path)+' in '+cite(route) : view ? symbol(view) : cite(state[0])
    const observations = [anchor]
    if (state.length) observations.push('State or events at '+state.slice(0,3).map(symbol).join(', '))
    const child = rendered.get(file)?.find(n=>n.file!==file)
    if (child) observations.push('References '+symbol(child))
    return observations.join(' · ')+'. '+checkFor(state)
  }
  const routeLine = (r:Route) => code(r.path)+' in '+cite(r)+' · '+code(r.origin)
  const documents = project.docs.filter(f=>!example.test(f))
  const tokens = snapshot.tokens.filter(t=>!example.test(t.file)).sort((a,b)=>b.uses-a.uses)
  const {components:c,styles:s,architecture:a,profile:p} = data.stats
  const designIssues = findings.filter(f=>['components','styles','design'].includes(f.category))
  return {
    'PRODUCT.md':page('Product overview',
      'The selected tree contains '+quantity(components.length,'component declaration')+' and '+quantity(routes.length,'route candidate')+' outside recognized examples. Confirm the intended users, their goals and success criteria with the product owner.',
      section('Project signals',[
        project.stack.length?'Detected stack · '+names(project.stack):'No supported framework detected. Confirm the application root.',
        project.manifests.length?'Manifest paths · '+names(project.manifests):'No recognized package manifests found.',
        documents.length?'Existing references · '+names(documents):'No recognized product documents found within the scan scope.'
      ].join('\n\n')),
      section('Areas in the selected tree',list(areas,area=>{
        const sample = area.representatives[0]
        const site = byFile.get(sample)?.find(n=>['route','component','state'].includes(n.kind))
        return code(area.id)+' · '+quantity(area.files,'file')+' · '+quantity(area.components,'component')+' · '+
          quantity(area.findings,'finding')+(sample?' · '+cite(site ?? {file:sample,line:1}):'')
      },'No production areas resolved. Identify the main entry point and inspect unsupported files manually.',20)),
      section('Cross-area review',list(distributed(findings,area),issue,
        'No production findings retained. Check a rendered workflow before judging usability.',6)),
      '[Baseline report](reports/baseline.html) · [Findings](backlog/findings.json) · [Workflow checks](WORKFLOWS.md) · [Domain terms](DOMAIN.md)'),
    'DESIGN.md':page('Design system and interface',
      quantity(c.sharedControls,'shared control')+' · '+quantity(c.styledNativeControls,'styled native control')+' · '+
      quantity(c.reuseCandidates,'reuse candidate')+' · '+quantity(s.overrideCandidates,'possible override')+' · '+quantity(s.oneOffClusters,'one-off cluster'),
      section('Component use',list(ranked,n=>symbol(n)+' · referenced by '+quantity(consumers.get(n.id)!.length,'source file'),
        'No production JSX render references resolved. Check component imports, aliases and wrappers.',8)),
      section('CSS custom properties',list(tokens,t=>code(t.name)+' in '+cite(t)+' · '+quantity(t.uses,'observed reference')+' by name',
        'No custom properties retained from production styles. Check theme providers and preprocessing.',8)),
      section('Design checks',list(distributed(designIssues,area),issue,
        'No direct design signals retained. Compare keyboard focus, narrow layouts and error recovery in the rendered app.',8)),
      section('Storybook',code(project.storybook.state)+' · '+p.sourceStories+' source stories · '+p.indexedStories+' indexed · '+
        quantity(p.unlinkedComponents,'component')+' without a resolved story link. Freshness and rendering remain unverified.'),
      '[Tokens](design-system/tokens.json) · [Component inventory](design-system/components.json) · [Patterns](design-system/patterns.json) · [Inconsistencies](design-system/inconsistencies.json) · [Story gaps](storybook/gaps.json)'),
    'ARCHITECTURE.md':page('Architecture',
      quantity(a.modules,'module')+' · '+quantity(a.dependencies,'dependency edge')+' · '+quantity(a.cycles,'cycle')+' · '+
        quantity(a.boundaryCrossings,'boundary crossing')+' · '+quantity(a.mixedComponents,'mixed component'),
      section('Direct import targets',list(sharedModules,([target,users])=>code(target)+' · '+quantity(users.size,'importer')+' including '+names([...users].slice(0,2)),
        'No direct local imports resolved. Follow runtime loaders, path aliases and package boundaries manually.',8)),
      section('Dependencies to inspect',list(distributed(findings.filter(f=>['architecture','discovery'].includes(f.category)),area),issue,
        'No static dependency issues retained. Inspect how views obtain data and where side effects run.',8)),
      section('Other languages',Object.keys(project.backend).length
        ? Object.entries(project.backend).map(([lang,count])=>code(lang)+' · '+quantity(count,'file')).join(', ')+'. Only file fingerprints were collected. Check cross-language calls in the application.'
        : 'No recognized backend sources counted. Confirm where persistence and API boundaries live.'),
      '[Application graph](intelligence/application-graph.json) · [Dependency map](intelligence/dependency-map.json) · [Component registry](intelligence/component-registry.json)'),
    'DOMAIN.md':page('Domain vocabulary',
      'These names come from source declarations. Confirm their business meaning, ownership and allowed transitions before adopting them as product terminology.',
      section('Model and type candidates',list(models,symbol,
        'No model declarations resolved. Inspect data contracts, validation schemas and persistence definitions.')),
      section('State names',list(distributed(signals.filter(n=>!/^on[A-Z]/.test(n.label)),area),symbol,
        'No named state variables resolved. Trace one editable value from a screen to storage and back.',8)),
      section('Vocabulary in routes',list(routes,routeLine,
        'No route vocabulary detected. Compare the feature names in [the product map](PRODUCT.md) with the language in the running app.',8))),
    'WORKFLOWS.md':page('Workflow checks',
      'Each entry groups static observations from a file. The relationships and outcomes still need a walkthrough. Check the actor, preconditions, intended result, interruption and recovery in each area.',
      section('Candidate entry points',list(workflows,workflow,
        'No routes, views or event signals resolved. Choose an approved entry point and follow the primary action through its visible result.')),
      '[Navigation](NAVIGATION.md) · [Source graph](intelligence/application-graph.json) · [Story coverage](storybook/coverage.json)'),
    'NAVIGATION.md':page('Navigation',
      quantity(routes.length,'route candidate')+' from declarations or file conventions. Resolve redirects, guards and dynamic parameters in the running product before relying on reachability.',
      section('Observed paths',list(routes,routeLine,
        'No supported path declarations found. Inspect the bootstrap module, router configuration and any generated routes.',20)),
      section('Views to check',list(distributed(components,area),symbol,
        'No component declarations resolved. Trace an entry point with the appropriate framework tooling.',8)),
      '[Route registry](intelligence/route-registry.json) · [Workflow checks](WORKFLOWS.md)')
  }
}
