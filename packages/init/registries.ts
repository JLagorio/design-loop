import type { Snapshot } from '../core/index.js'
import { example } from '../discovery/examples.js'
import type { profile } from '../profile/index.js'
import type { Baseline } from './types.js'

const compare = (a:string,b:string) => a < b ? -1 : a > b ? 1 : 0
type Route = {file:string,line:number,path:string,origin:string}

// The graph includes script declarations and pages/app file conventions.
// For template stacks we can observe a route convention without parsing the UI.
export function routeEntries(snapshot:Snapshot, files:Map<string,string>): Route[] {
  const routes:Route[] = []
  for (const {kind,file,label,line} of snapshot.nodes) {
    if (kind === 'route' && !example.test(file)) routes.push({file,line,path:label,origin:'graph'})
  }
  for (const file of files.keys()) {
    if (example.test(file)) continue
    const svelte = /(?:^|\/)src\/routes\/((?:[^/]+\/)*)\+page(?:@[^/]*)?\.svelte$/i.exec(file)
    const vue = /(?:^|\/)pages\/(.+)\.vue$/i.exec(file)
    if (!svelte && !vue) continue
    const segments = (svelte?.[1] ?? vue![1]).split('/').filter(s => s && !/^\(.*\)$/.test(s))
    if (vue && segments.at(-1) === 'index') segments.pop()
    routes.push({file,line:1,path:'/'+segments.join('/'),origin:svelte?'sveltekit-convention':'nuxt-convention'})
  }
  return routes.sort((a,b)=>compare(a.file,b.file) || a.line-b.line || compare(a.path,b.path))
}

type Index = Map<string,string[]>
function append(index:Index, key:string, value:string) {
  const entries = index.get(key)
  if (entries) entries.push(value)
  else index.set(key,[value])
}

function links(snapshot:Snapshot) {
  const files = new Set(snapshot.nodes.filter(n => n.id === n.file).map(n=>n.file))
  const renderedBy:Index = new Map(), renders:Index = new Map(), importedBy:Index = new Map()
  const stories:Index = new Map(), covers:Index = new Map(), declarations:Index = new Map()
  const dependsOn:Index = new Map(), dependents:Index = new Map(), reexports:Index = new Map()
  const tokenConsumers:Index = new Map()
  for (const n of snapshot.nodes) if (n.kind === 'component') append(declarations,n.file,n.id)
  // Discovery emits unique, ordered edges. Each index stays linear in the graph size.
  for (const {kind,from,to} of snapshot.edges) {
    if (kind === 'renders') {
      append(renderedBy,to,from)
      append(renders,from,to)
    } else if (kind === 'covers') {
      append(stories,to,from)
      append(covers,from,to)
    } else if (kind === 'uses-token') {
      append(tokenConsumers,to,from)
    } else if (kind === 'imports' || kind === 'reexports') {
      if (files.has(to)) {
        append(kind === 'imports' ? dependsOn : reexports,from,to)
        append(dependents,to,from)
      } else if (kind === 'imports') append(importedBy,to,from)
    }
  }
  const modules = [...files].map(file=>({
    file,imports:dependsOn.get(file) ?? [],reexports:reexports.get(file) ?? [],
    dependents:[...new Set(dependents.get(file))]
  }))
  return {modules,renderedBy,renders,importedBy,stories,covers,declarations,tokenConsumers}
}

// A repeated set of JSX targets is a lead for a human review. The graph
// establishes co-occurrence in modules, not the rendered layout or order.
function compositions(renders:Index, production:Set<string>) {
  const groups = new Map<string,{componentIds:string[],files:string[]}>()
  for (const [file,targets] of renders) {
    if (example.test(file)) continue
    const componentIds = targets.filter(id=>production.has(id))
    if (componentIds.length < 2) continue
    const key = JSON.stringify(componentIds)
    const group = groups.get(key)
    if (group) group.files.push(file)
    else groups.set(key,{componentIds,files:[file]})
  }
  return [...groups.values()].filter(group=>group.files.length>1)
}

export function registries(data:Baseline, snapshot:Snapshot, project:ReturnType<typeof profile>,
  files:Map<string,string>): Record<string,unknown> {
  if (snapshot.sourceDigest !== data.sourceDigest) throw Error('Registry source revision differs from baseline')
  const {engine,digest,sourceDigest,limits} = data
  const base = {version:1,engine,digest,sourceDigest,limits,analysis:'static'}
  const index = links(snapshot)
  const components = snapshot.nodes.filter(n=>n.kind==='component' && !example.test(n.file)).map(n=>{
    const consumers = index.renderedBy.get(n.id) ?? []
    return {
      id:n.id,name:n.label,file:n.file,line:n.line,
      consumers:consumers.filter(file=>file!==n.file && !example.test(file)),
      localRender:consumers.includes(n.file),
      exampleConsumers:consumers.filter(file=>example.test(file)),
      importedBy:index.importedBy.get(n.id) ?? [],
      storyIds:index.stories.get(n.id) ?? []
    }
  })
  const production = new Set(components.map(n=>n.id))
  const routes = routeEntries(snapshot,files)
  // A router can declare many paths and render many components. Do not
  // construct a false many-to-many relationship between the two.
  const routeModules = [...new Set(routes.map(r=>r.file))].map(file=>({
    file,declaredComponentIds:index.declarations.get(file) ?? [],
    renderedComponentIds:(index.renders.get(file) ?? []).filter(id=>production.has(id))
  }))
  const ui = components.map(({id,name,file,line,consumers,storyIds})=>({
    id,name,file,line,consumerCount:consumers.length,storyCount:storyIds.length,
    inUIDirectory:/(?:^|\/)(?:ui|ui-kit|components|shared|design-system|primitives)\//i.test(file)
  }))
  const findings = data.findings.filter(f=>['components','styles','design'].includes(f.category))
    .map(f=>({...f,example:example.test(f.file)}))
  const repeated = new Set(['repeated-control','repeated-jsx','style.inline-repeat','design.duplicate-style'])
  const {state,configFiles,storyFiles,indexes,freshness,verification,unlinkedComponents,sourceWithoutIndex} = project.storybook
  const observed = indexes.some(i=>i.valid)
  const storyBase = {...base,state,freshness,verification}
  const stories = snapshot.nodes.filter(n=>n.kind==='story').map(n=>({
    id:n.id,name:n.label,file:n.file,line:n.line,
    componentIds:(index.covers.get(n.id) ?? []).filter(id=>production.has(id))
  }))
  const linked = components.filter(n=>n.storyIds.length)
  const coverage = {
    ...storyBase,sourceStoryCount:stories.length,indexedStoryCount:project.stats.indexedStories,
    componentCount:components.length,linkedComponentCount:linked.length,unlinkedComponentCount:unlinkedComponents.length,
    componentLinks:linked.map(n=>({componentId:n.id,storyIds:n.storyIds})),
    indexComparison:observed ? 'file-paths-only' : 'unavailable',
    storyFilesMatched:observed ? storyFiles.length-sourceWithoutIndex.length : null,
    stateCoverage:'unknown',renderedCoverage:'unknown'
  }
  return {
    'intelligence/application-graph.json':{
      ...base,stack:project.stack,appRoots:project.appRoots,backend:project.backend,
      coverage:data.coverageDetail,areas:data.areas,
      nodes:snapshot.nodes,edges:snapshot.edges
    },
    'intelligence/component-registry.json':{
      ...base,components,scope:'Production declarations. Consumers are distinct files with resolved JSX renders.'
    },
    'intelligence/route-registry.json':{
      ...base,routes,modules:routeModules,verification:'not-run',
      scope:'Static paths and file conventions. Module references do not establish a route target.'
    },
    'intelligence/dependency-map.json':{
      ...base,modules:index.modules,stats:data.stats.architecture,
      unresolved:snapshot.findings.filter(f=>f.rule==='unresolved-import' || f.rule.startsWith('unsupported-')),
      findings:data.findings.filter(f=>f.category==='architecture')
    },
    'design-system/tokens.json':{
      ...base,tokens:snapshot.tokens,scales:snapshot.scales,
      references:[...index.tokenConsumers].map(([tokenId,consumers])=>({tokenId,consumers})),
      scope:'Uses count references by name across files. Inspect theme and cascade before substitution.'
    },
    'design-system/components.json':{
      ...base,components:ui,stats:data.stats.components,
      reuseCandidates:findings.filter(f=>f.category==='components' && f.rule!=='repeated-jsx'),
      scope:'Directory and usage signals alone cannot establish shared design-system membership.'
    },
    'design-system/patterns.json':{
      ...base,stats:data.stats.styles,compositions:compositions(index.renders,production),
      patterns:findings.filter(f=>repeated.has(f.rule)),
      scope:'Compositions list modules with the same resolved component set. Check actual layout and behavior.'
    },
    'design-system/inconsistencies.json':{...base,findings,verification:'not-run'},
    'storybook/inventory.json':{...storyBase,configFiles,storyFiles,stories,indexes},
    'storybook/coverage.json':coverage,
    'storybook/gaps.json':{
      ...storyBase,unlinkedComponents,unlinkedStories:stories.filter(s=>!s.componentIds.length).map(s=>s.id),
      sourceWithoutIndex:observed ? sourceWithoutIndex : null,
      invalidIndexes:indexes.filter(i=>!i.valid).map(i=>i.file),
      unmatchedIndexEntries:indexes.filter(i=>i.valid && i.unmatched).map(i=>({file:i.file,count:i.unmatched})),
      next:observed ? 'Check freshness and render each required state in a trusted build and its application consumer.'
        : 'Locate or produce an approved index before comparing source and build coverage.'
    }
  }
}
