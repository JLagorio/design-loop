import { createHash } from 'node:crypto'
import type { Snapshot } from '../core/index.js'
import { example } from '../discovery/examples.js'
import { fileDigest, sourceArea } from '../discovery/source.js'
import type { profile } from '../profile/index.js'
import { routeEntries, stateNavigation, type StateTransition } from './navigation.js'
import type { NativeCall, WorkflowTrace } from './traces.js'
import type { Baseline, Finding } from './types.js'

type Site = {file:string, line:number}
type Node = Snapshot['nodes'][number]
type Route = ReturnType<typeof routeEntries>[number]
type Event = WorkflowTrace['events'][number]
type Inputs = [data:Baseline, snapshot:Snapshot, project:ReturnType<typeof profile>, files:Map<string,string>]

// The hash keeps punctuation, case and non-Latin paths distinct on disk.
// Never join a repository path directly to a generated file name.
export function areaNotePath(id:string) {
  const slug = id.toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,52).replace(/^-|-$/g,'') || 'area'
  return 'areas/'+slug+'-'+createHash('sha256').update(id).digest('hex').slice(0,12)+'.md'
}

// Only fixed or validated destinations become Markdown links. Keep source
// identifiers in code spans and never interpolate comments, literals or JSX.
function code(value:string) {
  const tick = String.fromCharCode(96)
  const clean = value.replace(/[\x00-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g,' ')
    .replaceAll(tick,'ˋ').replaceAll('<','‹').replaceAll('>','›')
  return tick + clean + tick
}
const cite = ({file,line}:Site) => code(file+':'+line)
const symbol = (n:Node) => code(n.label)+' in '+cite(n)
const section = (title:string,body:string) => body ? '## '+title+'\n\n'+body : ''
const quantity = (n:number,item:string,many=item+'s') => n+' '+(n===1?item:many)
const join = (items:string[])=>items.filter(Boolean).join(' · ')
// These are presentation budgets only. Each shortened list reports the
// remaining count. The registries and traces retain the underlying evidence.
function sample<T>(items:T[],render:(item:T)=>string,count=3,separator=', ') {
  const more=items.length-count
  return items.slice(0,count).map(render).join(separator)+(more>0?' · '+more+' more':'')
}
const names = (items:string[],count=3)=>sample(items,code,count)
function examples<T>(items:T[],render:(item:T)=>string,count=8) {
  const scope=items.length>count?'Showing '+count+' of '+items.length+'.\n\n':''
  return scope+bullets(items.slice(0,count).map(render))
}
const handler = (e:Event)=>e.handler ?? e.inlineCall
const bullets = (items:string[])=>items.map(item=>'- '+item).join('\n')
const issue = (f:Finding)=>join([code(f.rule)+' at '+cite(f),f.severity+' / '+f.confidence+' confidence',
  f.related?.length?'Related sites '+sample(f.related,cite,2):''])
function alternate(e:Event) {
  const words=(e.name+' '+(handler(e) ?? '')).replace(/([a-z])([A-Z])/g,'$1 $2').split(/[ _]+/)
  return words.some(w=>/^(cancel|reset|retry|close|dismiss|abort|back|error|fail|failure|restore|undo|discard|revert)$/i.test(w))
}
const via = (path:string[])=>path.length>2?' via '+sample(path.slice(1,-1),code,2,' → '):''
const testReason = {'route-visit':'route visit','screen-import':'imports screen module','write-import':'imports write module'}
function group<T>(items:Iterable<T>, key:(item:T)=>string) {
  const map=new Map<string,T[]>()
  for (const item of items) {
    const id=key(item)
    const rows=map.get(id)
    if (rows) rows.push(item)
    else map.set(id,[item])
  }
  return map
}

function nativeSite(call:NativeCall,source:(site:Site)=>string) {
  const targets=call.targets ?? []
  return code(call.command)+' at '+source(call)+(targets.length?' · Rust candidate '+sample(targets,cite,2):'')
}

function entryName(t:WorkflowTrace) {
  const stem=t.file.split('/').pop()!.replace(/\.[^.]+$/,'').toLowerCase()
  const screen=t.screens.find(s=>s.toLowerCase()===stem) ??
    t.screens.find(s=>/(Page|View|Form|Screen|Dialog|Wizard)$/.test(s)) ?? t.screens[0]
  return join([names(t.routes,2),screen?code(screen):''])
}
function actionName(e:Event) {
  return code(e.name)+(e.handler?(e.factory?' uses a handler from ':' → ')+code(e.handler):e.inlineCall?' calls '+code(e.inlineCall):'')
}
const meaningful=(t:WorkflowTrace)=>t.events.length || t.writes.length || t.nativeCalls.length ||
  t.components.length || t.tests.length || t.state.length

// Keep the event and its effect together, even if several controls share a
// source line. A native invocation may read or write. Its name cannot tell us.
function task(t:WorkflowTrace, source:(site:Site)=>string) {
  const named=(n:Site & {name:string})=>code(n.name)+' in '+source(n)
  const eventName=(e:Event)=>actionName(e)+' in '+source(e)
  const rows=['Entry '+source(t)]
  const key=(e:Event)=>JSON.stringify([e.file,e.line,e.name,handler(e)])
  const linked=new Set([...t.writes,...t.nativeCalls].map(w=>key(w.event)))
  const local=(site:Site)=>Number(site.file!==t.file)
  const operations=[...t.writes,...t.nativeCalls].sort((a,b)=>local(a.event)-local(b.event)||a.path.length-b.path.length)
  const calls=group(operations,op=>JSON.stringify([op.file,op.line,'kind' in op?op.kind:op.command,alternate(op.event)]))
  let represented=0
  for (const paths of [...calls.values()].slice(0,3)) {
    const op=paths[0]
    const outcome='kind' in op?code(op.kind)+' at '+source(op):'Native call '+nativeSite(op,source)
    rows.push((alternate(op.event)?'Possible alternate path ':'Action ')+eventName(op.event)+' → '+outcome+
      via(op.path)+(paths.length>1?' · '+quantity(paths.length,'observed path'):''))
    represented+=paths.length
  }
  if (operations.length>represented) rows.push(quantity(operations.length-represented,'additional call path')+' in the full trace inventory.')

  // Descendant controls often appear on dozens of pages. Prefer named actions
  // in this module, group repeated controls and cite a single anonymous site.
  const candidates=t.events.filter(e=>!linked.has(key(e))).sort((a,b)=>local(a)-local(b))
  const groups=group(candidates,e=>alternate(e)?'Possible alternate paths':handler(e)?'Actions':'Other bindings')
  for (const label of ['Actions','Possible alternate paths','Other bindings']) {
    const events=groups.get(label)
    if (!events) continue
    const sets=[...group(events,e=>JSON.stringify([e.name,handler(e)])).values()].sort((a,b)=>local(a[0])-local(b[0]) || b.length-a.length)
    const counted=(es:Event[])=>eventName(es[0])+(es.length>1?' × '+es.length:'')
    const summary=label==='Other bindings'
      ? sample(sets,es=>code(es[0].name)+' × '+es.length,3)+' · Example '+source(sets[0][0])
      : sample(sets,counted,2)
    rows.push((label==='Actions' && events.length===1?'Action':label+' ('+events.length+')')+' · '+summary)
  }
  if (t.state.length) rows.push('State · '+sample(t.state.slice().sort((a,b)=>local(a)-local(b)),named,2))
  if (t.components.length) {
    const targets=t.components.slice().sort((a,b)=>Number(b.shared)-Number(a.shared)||a.path.length-b.path.length)
    rows.push('Components · '+sample(targets,c=>named(c)+(c.shared?' (shared candidate)':'')+via(c.path),2))
  }
  if (t.tests.length) {
    const tests=[...group(t.tests,test=>test.match).values()]
    rows.push('Test links · '+tests.map(sites=>sample(sites,test=>source(test)+' · '+testReason[test.match],1)).join(', '))
  }
  return '### '+(entryName(t) || code(t.file))+'\n\n'+bullets(rows)
}

function indexNotes(data:Baseline, snapshot:Snapshot, project:ReturnType<typeof profile>, files:Map<string,string>) {
  const areas=data.areas ?? []
  const paths=new Map(areas.map(a=>[a.id,areaNotePath(a.id)]))
  const owners=new Map<string,string>()
  for (const a of areas) for (const file of a.representatives) owners.set(file,a.id)
  for (const f of data.findings) if (f.area) owners.set(f.file,f.area)
  const area=(file:string)=>{
    if (!owners.has(file)) {
      // planBreadth pairs a flat screen with its sibling CSS module.
      const stem=file.replace(/(?:\.module)?\.[^./]+$/i,'')
      owners.set(file,paths.has(stem)?stem:sourceArea(file))
    }
    return owners.get(file)!
  }
  const areaLink=(id:string,nested=false)=>paths.has(id)
    ? '['+code(id)+']('+(nested?'../':'')+paths.get(id)+')' : code(id)
  const byArea=<T extends {file:string}>(items:T[])=>group(items,item=>area(item.file))
  const byFile=<T extends {file:string}>(items:T[])=>group(items,item=>item.file)
  const production=snapshot.nodes.filter(n=>!example.test(n.file))
  const nodes=new Map(production.map(n=>[n.id,n]))
  const declarations=byFile(production.filter(n=>n.kind==='component'))
  const components=[...declarations.values()].flat()
  const models=production.filter(n=>n.kind==='model')
  const state=production.filter(n=>n.kind==='state' && !/^on[A-Z]/.test(n.label))
  const bindings=production.filter(n=>n.kind==='state' && /^on[A-Z]/.test(n.label))
  const routes=routeEntries(snapshot,files)
  const choices=stateNavigation(snapshot,files)
  const selectors=byArea(choices)
  const destinations=group(choices.filter(c=>c.target && area(c.file)!==area(c.target.file)),c=>area(c.target!.file))
  const selectedFiles=new Set(choices.flatMap(c=>c.target?[c.target.file]:[]))
  const tokens=snapshot.tokens.filter(t=>!example.test(t.file)).sort((a,b)=>b.uses-a.uses)
  const findings=data.findings.filter(f=>!example.test(f.file))
  const traces=data.workflow?.traces ?? []
  const nativeCalls=data.workflow?.nativeCalls ?? []
  const nativeByArea=byArea(nativeCalls)
  const nativeMatches=nativeCalls.filter(c=>c.targets?.length===1).length
  const storyNodes=new Map(snapshot.nodes.filter(n=>n.kind==='story').map(n=>[n.id,n]))
  const imports=new Map<string,string[]>(), consumers=new Map<string,string[]>(), stories=new Map<string,Site[]>()
  const rendered=new Map<string,Node[]>(), references=new Map<string,string[]>()
  const dependencies:{file:string,target:string,kind:string}[]=[]
  function append<T>(map:Map<string,T[]>,key:string,item:T) {
    const list=map.get(key)
    if (list) list.push(item)
    else map.set(key,[item])
  }
  for (const {kind,from,to} of snapshot.edges) {
    const target=nodes.get(to)
    if (!target) continue
    if (kind==='covers') {
      const story=storyNodes.get(from)
      if (story) append(stories,to,story)
      continue
    }
    const origin=nodes.get(from)
    if (!origin) continue
    if (kind==='renders' && target.kind==='component') {
      append(rendered,origin.file,target)
      if (origin.file!==target.file) append(consumers,to,origin.file)
    }
    if (kind==='imports' && target.kind==='model') append(references,to,origin.file)
    if ((kind==='imports'||kind==='reexports') && origin.file!==target.file && to===target.file) {
      if (kind==='imports') append(imports,to,origin.file)
      dependencies.push({file:origin.file,target:target.file,kind})
    }
  }
  const ranked=components.slice().sort((a,b)=>(consumers.get(b.id)?.length ?? 0)-(consumers.get(a.id)?.length ?? 0))
  const ordered=new Set([...paths.keys(),...routes.map(r=>area(r.file)),...traces.map(t=>area(t.file))])
  const scope=data.coverageDetail
  const extent=scope
    ? scope.scannedFiles+' of '+scope.eligibleFiles+' enumerated source files inspected'+(scope.enumerationComplete?'.':'. Enumeration was incomplete.')
    : quantity(data.counts.files,'source file')+' inspected.'
  const header='Static observations · '+code(data.digest.slice(0,12))+' · '+extent
  const page=(title:string,...parts:string[])=>[
    '# '+title,header+(data.limits.length?' See [coverage limits](audits/coverage.json).':''),...parts
  ].filter(Boolean).join('\n\n')+'\n'
  const model=(n:Node)=>join([symbol(n),references.has(n.id)?'Imported by '+names(references.get(n.id)!):''])
  const component=(n:Node)=>{
    const users=consumers.get(n.id) ?? []
    const examples=stories.get(n.id) ?? []
    return join([symbol(n),users.length?'Referenced by '+names(users):'',
      quantity(examples.length,'linked story','linked stories'),sample(examples,cite,1)])
  }
  const token=(t:Snapshot['tokens'][number])=>code(t.name)+' in '+cite(t)+' · '+quantity(t.uses,'observed reference')+' by name'
  const edge=(d:typeof dependencies[number])=>code(d.file)+' '+d.kind+' '+code(d.target)
  const route=(r:Route)=>code(r.path)+' in '+cite(r)+' · '+code(r.origin)
  const modules=byFile(routes)
  function navigation(entries:Route[]) {
    const file=entries[0].file
    const screens=declarations.get(file) ?? []
    const children=rendered.get(file) ?? []
    return join([sample(entries,route,3),screens.length?'Declares '+names(screens.map(n=>n.label)):'',
      children.length?'References '+sample(children,symbol,2):''])
  }
  const routeGroups=group(modules.values(),entries=>area(entries[0].file))
  const score=new Map(traces.map(t=>[t,Number(t.routes.length>0 || selectedFiles.has(t.file))*16+Number(!!t.writes.length)*8+
    Number(!!t.nativeCalls.length)*8+Number(t.events.some(e=>e.file===t.file && handler(e)))*4+
    Number(!!t.tests.length)*2+Number(!!t.events.length)]))
  const rankedTraces=traces.slice().sort((a,b)=>score.get(b)!-score.get(a)!)
  const work=byArea(rankedTraces)
  // An unrelated finding can reorder the global shortlist. Local ordering
  // depends only on observations displayed for this area.
  const issues=byArea(findings)
  const priority={error:0,warning:1,info:2}
  const compare=(a:string,b:string)=>a<b?-1:a>b?1:0
  for (const rows of issues.values()) rows.sort((a,b)=>priority[a.severity]-priority[b.severity] ||
    compare(a.file,b.file) || a.line-b.line || compare(a.rule,b.rule))
  const controls=byArea(ranked)
  const vocabulary=byArea(models)
  const states=byArea(state)
  const events=byArea(bindings)
  const modulesByArea=byArea(production.filter(n=>n.id===n.file))
  const properties=byArea(tokens)
  const outgoing=byArea(dependencies)
  const incoming=group(dependencies.filter(d=>area(d.file)!==area(d.target)),d=>area(d.target))
  function surface(id:string) {
    const tasks=work.get(id) ?? []
    const lead=tasks[0]
    if (!lead) return names((vocabulary.get(id) ?? []).map(n=>n.label),2)
    const calls=[...lead.writes,...lead.nativeCalls]
    const op=calls.find(c=>c.event.file===lead.file) ?? calls[0]
    const e=op?.event ?? lead.events.find(e=>handler(e) && e.file===lead.file) ?? lead.events.find(e=>handler(e))
    const action=e?actionName(e)+(op?' → '+code('kind' in op?op.kind:op.command):''):''
    return join([entryName(lead) || code(lead.file),action])
  }
  const summaries=areas.map(a=>join([areaLink(a.id),quantity(a.files,'file'),quantity(a.findings,'finding'),
    surface(a.id) || names(a.representatives,1)]))
  const source=(detail:boolean)=>({file,line}:Site)=>{
    // Source targets are relative to the map. Unknown paths and names outside
    // this conservative alphabet still receive a non-clickable citation.
    const parts=file.split('/')
    if (!files.has(file) || parts.some(p=>!p || p==='.' || p==='..' || !/^[a-zA-Z0-9 ._@()+$[\]-]+$/.test(p)) ||
        !Number.isSafeInteger(line) || line<1) return cite({file,line})
    const uri=parts.map(p=>encodeURIComponent(p).replaceAll('(','%28').replaceAll(')','%29')).join('/')
    return '['+cite({file,line})+']('+(detail?'../../':'../')+uri+'#L'+line+')'
  }
  function statePath(c:StateTransition,detail=false) {
    const site=source(detail)
    return join([code(c.selector)+' = '+code(c.value)+' in '+site(c)+' → '+code(c.component),
      c.target?site(c.target)+' · '+areaLink(area(c.target.file),detail):'Component source unresolved'])
  }
  function gapSummary(items:WorkflowTrace[],detail=false) {
    const groups=new Map<string,string[]>()
    for (const t of items) for (const gap of t.gaps) append(groups,gap,t.file)
    return bullets([...groups].map(([gap,modules])=>join([quantity(modules.length,'module'),code(gap),detail?names(modules):''])))
  }
  function workflowGroup(items:WorkflowTrace[],detail:boolean) {
    const link=source(detail)
    const rows:string[]=[], unresolved:WorkflowTrace[]=[]
    for (const t of items) {
      if (meaningful(t)) rows.push(task(t,link))
      else unresolved.push(t)
    }
    if (unresolved.length) rows.push('### Entry modules without a resolved interaction\n\n'+
      bullets(unresolved.map(t=>join([names(t.routes),names(t.screens),link(t)]))))
    return rows.join('\n\n')
  }
  function main():Record<string,string> {
    const workflow=data.workflow
    const docs=project.docs.filter(f=>!example.test(f))
    const {components:c,styles:s,architecture:a,profile:p}=data.stats
    const designIssues=findings.filter(f=>['components','styles','design'].includes(f.category))
    const sharedModules=[...imports].sort((a,b)=>b[1].length-a[1].length)
    const architectureIssues=findings.filter(f=>['architecture','discovery'].includes(f.category))
    const navigationSections:string[]=[],workflowSections:string[]=[]
    // Show distinct surfaces before taking more examples from one area. The
    // linked area documents cover every entry, even those without bindings.
    const leads=[...work.values()].map(items=>items[0]).sort((a,b)=>score.get(b)!-score.get(a)!)
    const highlights=new Set(leads.slice(0,8))
    const directory:string[]=[]
    for (const id of ordered) {
      const groups=routeGroups.get(id)
      if (groups) navigationSections.push(section(areaLink(id),bullets(groups.map(navigation))))
      const items=work.get(id)
      if (!items) continue
      if (highlights.has(items[0])) workflowSections.push(section(areaLink(id),workflowGroup([items[0]],false)))
      directory.push(join([areaLink(id),quantity(items.length,'entry module'),surface(id)]))
    }
    const fallback=workflowSections.length?[]:[...routes.map(route),...bindings.map(symbol),...components.map(symbol)]
    const native=project.stack.includes('Tauri') || nativeCalls.length
      ? 'Tauri is detected. Native command behavior, Rust persistence and desktop error recovery remain unverified.' : ''
    const crossings=[...incoming].sort((a,b)=>b[1].length-a[1].length).map(([destination,links])=>{
      const sources=[...new Set(links.map(d=>area(d.file)))]
      return join([areaLink(destination),quantity(links.length,'incoming dependency','incoming dependencies'),
        'From '+sample(sources,id=>areaLink(id))])
    })
    const compositions=group([...rendered].filter(([,targets])=>targets.length>1),
      ([,targets])=>JSON.stringify(targets.map(n=>n.id).sort()))
    const repeated=[...compositions.values()].filter(rows=>rows.length>1)
      .map(rows=>join([sample(rows[0][1],symbol,2),'Together in '+names(rows.map(([file])=>file))]))
    const headline=workflow ? join([quantity(workflow.stats.traces,'entry module'),workflow.stats.withEvents+' with event bindings',
      workflow.stats.withWrites+' with a write path',workflow.stats.withTests+' with related test files']) : ''
    const gaps=gapSummary(traces)
    const effects=rankedTraces.flatMap(t=>t.writes.map(w=>join([code(t.file),code(w.kind),cite(w)+via(w.path)])))
    const nativeSummary=nativeCalls.length?join([quantity(nativeCalls.length,'native call site'),
      quantity(new Set(nativeCalls.map(c=>c.command)).size,'command'),nativeMatches+' sites matching one Rust declaration by name',
      quantity(traces.filter(t=>t.nativeCalls.length).length,'entry module')+' with a path to a command']):''
    const mostUsed=ranked.find(c=>consumers.has(c.id) && !stories.has(c.id))
    const reuse=mostUsed?symbol(mostUsed)+' is referenced from '+quantity(consumers.get(mostUsed.id)!.length,'other file')+
      ' with no resolved story. Compare its variants across '+names(consumers.get(mostUsed.id)!,2)+'.':''
    const direct=rankedTraces.filter(t=>t.tests.some(test=>test.match!=='write-import'))
    const withoutDirect=rankedTraces.filter(t=>(t.writes.length || t.nativeCalls.length) && !t.tests.some(test=>test.match!=='write-import'))
    const evidence=traces.length?'A screen import or unique route visit connects tests to '+direct.length+' of '+traces.length+' entry modules.'+
      (withoutDirect.length?' Of the entries with writes or native calls, '+withoutDirect.length+' lack that direct test evidence, including '+code(withoutDirect[0].file)+'.':''):''
    const primaryFindings=areas.flatMap(a=>a.leading.slice(0,1).map(f=>areaLink(a.id)+' · '+issue(f)))
    const rankedModels=models.slice().sort((a,b)=>(references.get(b.id)?.length ?? 0)-(references.get(a.id)?.length ?? 0))
    const designGroups=[...group(designIssues,f=>f.rule).values()]
    const focus=rankedTraces.filter(t=>t.events.some(e=>handler(e))).map(t=>join([entryName(t),
      names([...new Set(t.events.flatMap(e=>handler(e) ?? []))]),cite(t)]))
    return {
      'PRODUCT.md':page('Product overview',
        join([quantity(areas.length,'source area'),quantity(routes.length,'route candidate'),quantity(choices.length,'state selection'),quantity(components.length,'component declaration'),headline]),
        section('Project signals',[
          project.stack.length?'Detected stack · '+names(project.stack,12):'No supported framework detected.',
          project.manifests.length?'Manifest paths · '+names(project.manifests):'No recognized package manifests found.',
          docs.length?'Existing references · '+names(docs):'No recognized product documents found within the scan scope.'
        ].join('\n\n')),
        section('Surfaces and actions by area',bullets(summaries) || 'No production areas resolved.'),
        section('Leading findings across areas',examples(primaryFindings,x=>x,6)),
        'The map uses source paths, declared names and observed handlers. User roles, business goals and successful outcomes require product evidence.',
        '[Baseline report](reports/baseline.html) · [Findings](backlog/findings.json) · [Recurring findings](backlog/recurrence.json) · [Workflows](WORKFLOWS.md) · [Domain terms](DOMAIN.md)'),
      'DESIGN.md':page('Design system and interface',
        join([quantity(c.sharedControls,'shared control'),quantity(c.styledNativeControls,'styled native control'),
          quantity(c.reuseCandidates,'reuse candidate'),quantity(s.overrideCandidates,'possible override'),quantity(s.oneOffClusters,'one-off cluster')]),
        reuse,
        section('Component consumers and story links',examples(ranked,component) || 'No production component declarations resolved.'),
        section('Repeated sets of component references',examples(repeated,x=>x,5)),
        section('CSS custom properties',examples(tokens,token) || 'No custom properties retained from production styles.'),
        section('Design findings',examples(designGroups,fs=>quantity(fs.length,'finding')+' · '+issue(fs[0])) || 'No direct design signals retained.'),
        section('Storybook',code(project.storybook.state)+' · '+p.sourceStories+' source stories · '+p.indexedStories+' indexed · '+
          quantity(p.unlinkedComponents,'component')+' without a resolved story link. Freshness and rendering remain unverified.'),
        '[Tokens](design-system/tokens.json) · [Components](design-system/components.json) · [Patterns](design-system/patterns.json) · [Inconsistencies](design-system/inconsistencies.json) · [Story gaps](storybook/gaps.json)'),
      'ARCHITECTURE.md':page('Architecture',
        join([quantity(a.modules,'module'),quantity(a.dependencies,'dependency edge'),quantity(a.cycles,'cycle'),
          quantity(a.boundaryCrossings,'boundary crossing'),quantity(a.mixedComponents,'mixed component')]),
        section('Direct import targets',examples(sharedModules,([target,users])=>code(target)+' · '+quantity(users.length,'importer')+' · '+names(users,2)) || 'No direct local imports resolved.'),
        section('Cross-area imports and re-exports',examples(crossings,x=>x)),
        section('Write paths from entry modules',examples(effects,x=>x)),native,
        section('Native command sites',nativeSummary?nativeSummary+'\n\n'+examples(nativeCalls,c=>nativeSite(c,source(false))):''),
        section('Dependencies to inspect',examples(architectureIssues,issue)),
        section('Other languages',Object.keys(project.backend).length
          ? Object.entries(project.backend).map(([lang,count])=>code(lang)+' · '+quantity(count,'file')).join(', ')+(nativeCalls.length?'. Rust commands were matched by declaration name. Registration and runtime effects remain unverified.':'. Only file fingerprints were collected.')
          : 'No recognized backend sources counted.'),
        '[Native command inventory](intelligence/workflow-traces.json) · [Application graph](intelligence/application-graph.json) · [Dependency map](intelligence/dependency-map.json) · [Component registry](intelligence/component-registry.json)'),
      'DOMAIN.md':page('Domain vocabulary',
        'Names from declarations and imports are leads for business terminology. Their meaning, ownership and allowed transitions remain unverified.',
        section('Model and type candidates',examples(rankedModels,model,12) || 'No model declarations resolved.'),
        section('State names',examples([...states.values()].map(ns=>ns[0]),symbol) || 'No named state variables resolved.'),
        section('Screen and handler names',examples(focus,x=>x)),
        section('View selection names',examples(choices,c=>statePath(c))),
        section('Vocabulary in routes',examples(routes,route) || 'No route vocabulary detected.'),
        '[All declarations](intelligence/application-graph.json) · [Areas](PRODUCT.md)'),
      'WORKFLOWS.md':page('Workflows and actions',headline,
        'Each group follows a source module through its render references and handler calls. Alternate paths are inferred from names. Runtime order, persistence, recovery and test results remain unverified.',
        evidence,section('Evidence gaps across entries',gaps),native,nativeSummary,
        traces.length?'Showing '+highlights.size+' of '+traces.length+' entry modules below. Area pages summarize every entry. The [full trace inventory](intelligence/workflow-traces.json) retains individual bindings, call paths and test sites.':'',
        workflowSections.join('\n\n') || section('Unconnected source signals',bullets(fallback) || 'No routes, views or event signals resolved.'),
        section('All workflow areas',bullets(directory)),
        '[Navigation](NAVIGATION.md) · [Workflow traces](intelligence/workflow-traces.json) · [Source graph](intelligence/application-graph.json) · [Story coverage](storybook/coverage.json)'),
      'NAVIGATION.md':page('Navigation',
        quantity(routes.length,'route candidate')+' from declarations or file conventions. Routes grouped together share a module. Component references do not establish route targets, guards or redirects.',
        project.stack.includes('Tauri')?'Desktop views may switch through application state. Page filenames alone do not establish navigable URLs.':'',
        choices.length?section('State-driven views',quantity(choices.length,'selection')+' with '+choices.filter(c=>c.target).length+
          ' resolved component targets. These conditions select JSX branches. Runtime transitions and access remain unverified.\n\n'+examples(choices,c=>statePath(c),24)):'',
        navigationSections.join('\n\n') || 'No supported path declarations found.',
        section('Other entry modules',examples(rankedTraces.filter(t=>!modules.has(t.file) && !selectedFiles.has(t.file)),t=>join([names(t.screens),cite(t),areaLink(area(t.file))]))),
        '[Route registry](intelligence/route-registry.json) · [Workflows](WORKFLOWS.md)')
    }
  }
  // Only local module paths and bytes contribute to the source stamp. The
  // content can still change when references across an area boundary change.
  function areaStamp(members:Node[]) {
    const hash=createHash('sha256')
    for (const file of members.map(m=>m.file).sort()) {
      const digest=fileDigest(files,file) ?? createHash('sha256').update(files.get(file) ?? '').digest('hex')
      hash.update(JSON.stringify([file,digest])+'\n')
    }
    return code(hash.digest('hex').slice(0,12))
  }
  function details():Record<string,string> {
    const output:Record<string,string>={}
    for (const a of areas) {
      const id=a.id
      const path=paths.get(id)!
      if (output[path]) throw Error('Area note path collision')
      const items=work.get(id) ?? []
      // Explicitly label the sample when file-only nodes include shells or
      // empty modules excluded by the planner.
      const members=modulesByArea.get(id) ?? []
      const direct=items.filter(t=>t.tests.some(check=>check.match!=='write-import')).length
      const reachable=new Set((incoming.get(id) ?? []).map(edge=>edge.file))
      const sourceList=members.length===a.files
        ? section('Source files',examples(members,source(true),5))
        : section('Representative files',bullets(a.representatives.map(code)))
      output[path]=[
        '# '+code(id),
        'Static area map · Indexed module fingerprint '+areaStamp(members)+
          ' · [Current baseline, source digest and coverage](../audits/coverage.json)',
        join([quantity(a.files,'file'),quantity(a.uiFiles,'UI source file'),quantity(a.components,'component'),quantity(a.findings,'finding')]),
        join([items.length?quantity(items.length,'entry module')+' · '+direct+' with a test import or route visit':'',
          reachable.size?quantity(reachable.size,'importer or re-exporter','importers or re-exporters')+' in other areas':'']),
        sourceList,
        section('Route modules',bullets((routeGroups.get(id) ?? []).map(navigation))),
        section('State-driven views',examples(selectors.get(id) ?? [],c=>statePath(c,true),12)),
        section('Selected from other areas',examples(destinations.get(id) ?? [],c=>statePath(c,true))),
        section('Actions and source paths',workflowGroup(items,true)),
        section('Native command sites',examples(nativeByArea.get(id) ?? [],c=>nativeSite(c,source(true)))),
        section('Evidence gaps',gapSummary(items,true)),
        section('Components and consumers',examples(controls.get(id) ?? [],component,5)),
        section('CSS custom properties',examples(properties.get(id) ?? [],token,5)),
        section('Model and state declarations',examples([...(vocabulary.get(id) ?? []).map(model),...(states.get(id) ?? []).map(symbol)],x=>x,6)),
        section('Local event declarations',items.length?'':examples(events.get(id) ?? [],symbol,4)),
        section('Module dependencies',examples(outgoing.get(id) ?? [],d=>{
          const target=area(d.target)
          return join([edge(d),target===id?'':areaLink(target,true)])
        },5)),
        section('Consumers in other areas',examples(incoming.get(id) ?? [],d=>areaLink(area(d.file),true)+' · '+edge(d),5)),
        section('Static findings',examples(issues.get(id) ?? [],issue,6)),
        '[All view selections](../intelligence/route-registry.json) · [All workflow paths](../intelligence/workflow-traces.json) · [Full source graph](../intelligence/application-graph.json)',
        '[Product](../PRODUCT.md) · [Workflows](../WORKFLOWS.md) · [Findings](../backlog/findings.json)'
      ].filter(Boolean).join('\n\n')+'\n'
    }
    return output
  }
  return {main,details}
}

export function notes(...inputs:Inputs):Record<string,string> {
  return indexNotes(...inputs).main()
}

export function areaNotes(...inputs:Inputs):Record<string,string> {
  return indexNotes(...inputs).details()
}
