import type { Snapshot } from '../core/index.js'
import { example } from '../discovery/examples.js'
import { allowsFileRoutes } from '../discovery/resolution.js'
import type { Selection } from '../discovery/syntax.js'

type Route = {file:string,line:number,path:string,origin:string}
export type StateTransition = Selection & {file:string,target?:{file:string,line:number,name:string}}
const compare = (a:string,b:string)=>a<b ? -1 : a>b ? 1 : 0
const production = (file:string)=>!example.test(file) && !/(?:^|\/)e2e\/|\.(?:e2e|cy)\./i.test(file)

// Read selector facts from the original AST pass. Only the graph's own binding
// resolution can associate a JSX name with a source declaration across files.
export function stateNavigation(snapshot:Snapshot,files:Map<string,string>):StateTransition[] {
  const targets = new Map<string,NonNullable<StateTransition['target']>>()
  const transitions:StateTransition[] = []
  for (const {id,file,line,kind,label} of snapshot.nodes) {
    if (kind==='component' && production(file) && files.has(file)) targets.set(id,{file,line,name:label})
  }
  for (const {file,navigation} of snapshot.nodes) {
    if (!navigation || !production(file) || !files.has(file)) continue
    for (const {targetId,...selection} of navigation) {
      const target = targetId ? targets.get(targetId) : undefined
      transitions.push(target ? {file,...selection,target} : {file,...selection})
    }
  }
  return transitions.sort((a,b)=>compare(a.file,b.file) || a.line-b.line)
}

// Keep URL candidates separate from state selections. In particular, a
// matching key in a switch must never create a route-visit test association.
export function routeEntries(snapshot:Snapshot,files:Map<string,string>):Route[] {
  const routes:Route[] = []
  for (const {kind,file,label,line,origin} of snapshot.nodes) {
    if (kind==='route' && production(file)) routes.push({file,line,path:label,origin:origin ?? 'graph'})
  }
  for (const file of files.keys()) {
    if (!production(file)) continue
    const svelte = /(?:^|\/)src\/routes\/((?:[^/]+\/)*)\+page(?:@[^/]*)?\.svelte$/i.exec(file)
    const vue = /(?:^|\/)pages\/(.+)\.vue$/i.exec(file)
    if ((!svelte && !vue) || !allowsFileRoutes(file,snapshot.resolution)) continue
    const segments = (svelte?.[1] ?? vue![1]).split('/').filter(s => s && !/^\(.*\)$/.test(s))
    if (vue && segments.at(-1) === 'index') segments.pop()
    routes.push({file,line:1,path:'/'+segments.join('/'),origin:svelte?'sveltekit-convention':'nuxt-convention'})
  }
  return routes.sort((a,b)=>compare(a.file,b.file) || a.line-b.line || compare(a.path,b.path))
}
