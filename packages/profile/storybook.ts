import { example } from '../discovery/examples.js'
import { posix } from 'node:path'
import type { Graph } from '../discovery/index.js'

export const isStory = /\.(?:stories|story)\.(?:[cm]?[jt]sx?|svelte|vue|mdx)$/i
export const isIndex = /(?:^|\/)storybook-static\/index\.json$/
export const isConfig = /(?:^|\/)\.storybook\/.+\.(?:[cm]?[jt]sx?|s?css|html|json)$/i

export function object(value:unknown):value is Record<string,unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function readIndex(file:string, data:Buffer|undefined, digest:string) {
  const invalid = {file,digest,valid:false,ids:[] as string[],docs:0,tests:0,imports:[] as string[]}
  if (!data) return invalid
  try {
    const index:unknown = JSON.parse(data.toString('utf8'))
    if (!object(index) || (index.v !== 4 && index.v !== 5) || !object(index.entries)) return invalid
    const entries = Object.keys(index.entries)
    if (entries.length > 20000) return invalid
    const result = {...invalid, valid:true, ids:[] as string[], imports:[] as string[]}
    const base = posix.dirname(posix.dirname(file))
    for (const id of entries.sort()) {
      const item = index.entries[id]
      if (!object(item) || item.id !== id || !/^[\w.-]{1,256}$/.test(id) ||
          typeof item.importPath !== 'string' || !item.importPath.trim()) return invalid
      if (item.type === 'docs') { result.docs++; continue }
      if (item.type !== 'story') return invalid
      if (item.subtype === 'test') { result.tests++; continue }
      if (item.subtype !== undefined && item.subtype !== 'story') return invalid
      result.ids.push(id)
      // Never resolve an index entry on disk. Match relative import strings only.
      const path = item.importPath.replaceAll('\\','/')
      result.imports.push(/^(?:\/|[\w+-]+:)/.test(path) ? '' : posix.join(base,path))
    }
    return result
  } catch { return invalid }
}

export function coverage(graph:Pick<Graph,'nodes'|'edges'>, configFiles:string[], storyFiles:string[],
  builds:ReturnType<typeof readIndex>[], configured:boolean, limits:Set<string>) {
  const unmatched = new Set(storyFiles.sort())
  const sources = new Set(storyFiles)
  const indexes = builds.map(({imports,...index}) => {
    for (const path of imports) unmatched.delete(path)
    return {...index,stories:imports.length,unmatched:imports.filter(path => !sources.has(path)).length}
  })
  const linked = new Set(graph.edges.filter(edge => edge.kind === 'covers').map(edge => edge.to))
  const components = graph.nodes.filter(node => node.kind === 'component' && !example.test(node.file))
  const unlinkedComponents = components.filter(n => !linked.has(n.id)).map(n => n.id).sort()
  const invalid = indexes.some(item => !item.valid)
  if (invalid) limits.add('Storybook index invalid, unsupported or incomplete')
  const state = invalid ? 'invalid-index' : indexes.length ? 'indexed' : configured || configFiles.length
    ? 'configured' : storyFiles.length ? 'source-only' : 'not-detected'
  return {
    storybook:{state,configFiles:configFiles.sort(),storyFiles,indexes,unlinkedComponents,
      sourceWithoutIndex:[...unmatched],freshness:'unknown' as const, verification:'not-run' as const},
    stats:{storyFiles:storyFiles.length,sourceStories:graph.nodes.filter(n => n.kind === 'story').length,
      indexedStories:indexes.reduce((sum,s) => sum + s.stories,0), linkedComponents:components.length - unlinkedComponents.length,
      unlinkedComponents:unlinkedComponents.length},
  }
}
