import type {Snapshot} from '../core/index.js'
import {fileDigest, type scan} from '../discovery/source.js'
import {managedCoverage} from './survey.js'

type Module = {file:string,hash:string,imports:string[],area?:string}
type Revision = {version:1,digest:string,metadata:string,modules:Module[]}
export type Delta = {
  mode:'initial'|'compared'|'reindexed', previousDigest?:string, added:string[], edited:string[], removed:number,
  relinked:string[], affected:string[], tests:string[], areas:string[], metadataChanged:boolean
}

// Always rebuild links. A removed, excluded, or aliased target can change its
// consumers even when their cached syntax and bytes are completely unchanged.
export async function sourceDelta(root:string,digest:string,metadata:string,sources:ReturnType<typeof scan>,
  snapshot:Snapshot,areas:Map<string,string>,previousDigest?:string) {
  const imports=new Map<string,Set<string>>()
  for (const edge of snapshot.edges) {
    if (!['imports','reexports'].includes(edge.kind) || !sources.files.has(edge.from) || !sources.files.has(edge.to)) continue
    if (!imports.has(edge.from)) imports.set(edge.from,new Set())
    imports.get(edge.from)!.add(edge.to)
  }
  const modules=[...sources.files.keys()].sort().map(file=>({
    file,hash:fileDigest(sources.files,file)!,imports:[...imports.get(file) ?? []].sort(),area:areas.get(file)
  }))
  const revision:Revision={version:1,digest,metadata,modules}
  const last=previousDigest ? await managedCoverage(root).catch(()=>undefined) : undefined
  const prior=last?.revision
  // Keep the last transition available until a new revision is published.
  if (last?.digest===digest && last.delta && prior?.digest===digest && previousDigest===digest)
    return {revision,delta:last.delta}
  const usable = prior && prior.version===1 && prior.digest===previousDigest && Array.isArray(prior.modules)
  const old=new Map((usable ? prior.modules : []).map(row=>[row.file,row]))
  const metadataChanged=!!usable && prior.metadata!==metadata
  const delta:Delta={mode:usable?'compared':previousDigest?'reindexed':'initial',previousDigest,
    added:[],edited:[],removed:0,relinked:[],affected:[],tests:[],areas:[],metadataChanged}
  if (!usable) return {revision,delta}
  const pending=new Set<string>()
  const consumers=new Map<string,string[]>()
  for (const row of modules) {
    const before=old.get(row.file)
    old.delete(row.file)
    if (!before) delta.added.push(row.file)
    else if (before.hash!==row.hash) delta.edited.push(row.file)
    else if (JSON.stringify(before.imports)!==JSON.stringify(row.imports)) delta.relinked.push(row.file)
    else if (!metadataChanged) continue
    pending.add(row.file)
  }
  // Paths no longer in scope are never copied from the prior ledger.
  delta.removed=old.size
  for (const row of modules) for (const dependency of row.imports) {
    if (!consumers.has(dependency)) consumers.set(dependency,[])
    consumers.get(dependency)!.push(row.file)
  }
  for (const file of pending) for (const consumer of consumers.get(file) ?? []) pending.add(consumer)
  delta.affected=[...pending].sort()
  delta.tests=delta.affected.filter(file=>/(?:^|\/)(?:__tests__|tests?|specs?|e2e)\/|\.(?:test|spec|cy|e2e)\.[^.]+$/i.test(file))
  delta.areas=[...new Set(delta.affected.flatMap(file=>areas.get(file)??[]))].sort()
  return {revision,delta}
}

export type Changes = {revision?:Revision,delta?:Delta}
