import { posix } from 'node:path'
import type { Snapshot } from '../core/index.js'
import { example } from '../discovery/examples.js'
import { isHtmlShell, sourceArea } from '../discovery/source.js'
import type { Finding } from './types.js'

export type Area = {
  id:string
  files:number
  uiFiles:number
  components:number
  routes:number
  findings:number
  representatives:string[]
  leading:Finding[]
  reviewFiles:string[]
}

type Group = {area:Area, files:string[], issues:Finding[]}
const compare = (a:string,b:string) => a < b ? -1 : a > b ? 1 : 0
const severity = {error:0,warning:1,info:2}
const entry = /(?:^|\/)(?:app|index|main|page|layout|routes?)\.[mc]?[jt]sx?$/i
const markup = /\.(?:[mc]?[jt]sx|html|svelte|vue)$/i
const stylesheet = /\.s?css$/i
const shared = /(?:^|\/)(?:ui|ui-kit|components|shared|common|primitives|design-system)$/i
const scope = (id:string) => /^(?:apps|packages|clients|libs)\/[^/]+/i.exec(id)?.[0] ?? '.'
const stem = (file:string) => file.replace(/(?:\.module)?\.[^./]+$/i,'')

// Prefer a new area before taking a second issue from the same surface. Within
// each round, errors come first. Then avoid redundant categories and rules,
// spreading otherwise equivalent findings across independent workspaces.
function prioritize(groups:Group[], ranked:Finding[]) {
  const top:Finding[] = []
  const selected = new Set<Finding>()
  const usedAreas = new Map<string,number>()
  const usedApps = new Map<string,number>()
  const categories = new Set<string>()
  const rules = new Set<string>()
  const candidates = ranked.filter(f => f.area)
  while (top.length < 6) {
    let next:Finding|undefined
    let best = Infinity
    for (const f of candidates) {
      const id = f.area!
      if (top.some(g => g.area === id && g.rule === f.rule)) continue
      const score = (usedAreas.get(id) ?? 0)*128 +
        (f.severity === 'error' ? 0 : 64) + (categories.has(f.category) ? 32 : 0) +
        (f.severity === 'info' ? 16 : 0) + (rules.has(f.rule) ? 8 : 0) +
        (usedApps.get(scope(id)) ?? 0)
      if (score < best) { next = f; best = score }
    }
    if (!next) break
    selected.add(next)
    top.push(next)
    usedAreas.set(next.area!, (usedAreas.get(next.area!) ?? 0)+1)
    const app = scope(next.area!)
    usedApps.set(app,(usedApps.get(app) ?? 0)+1)
    categories.add(next.category)
    rules.add(next.rule)
  }
  const round = new Map<Finding,number>()
  for (const {area,issues} of groups) {
    let n = 0
    for (const f of issues) {
      if (!selected.has(f)) round.set(f,n++)
      if (area.leading.length < 3 && !area.leading.some(g => g.rule === f.rule)) area.leading.push(f)
    }
  }
  const rest = candidates.filter(f => !selected.has(f))
  rest.sort((a,b)=>severity[a.severity]-severity[b.severity] || round.get(a)!-round.get(b)!)
  return {top,findings:[...top,...rest,...ranked.filter(f => !f.area)]}
}

// Spread the review budget across workspaces even when one has hundreds of
// routes. Within a workspace keep shared UI and app entry points in view.
function interleave(groups:Group[]) {
  const seen = new Map<string,number>()
  const order = (g:Group) => !g.area.uiFiles ? 4 : shared.test(g.area.id) ? 0 :
    g.area.routes || g.files.some(file => entry.test(file)) ? 1 : g.area.findings ? 2 : 3
  return groups.map(group=>({group,priority:order(group)}))
    .sort((a,b)=>a.priority-b.priority || compare(a.group.area.id,b.group.area.id))
    .map(({group,priority})=>{
      const app = scope(group.area.id)
      const turn = seen.get(app) ?? 0
      seen.set(app,turn+1)
      return {group,turn,priority}
    })
    .sort((a,b)=>Number(!a.group.area.uiFiles)-Number(!b.group.area.uiFiles) ||
      a.turn-b.turn || a.priority-b.priority)
    .map(item=>item.group)
}

export function planBreadth(files:Map<string,string>, snapshot:Snapshot, findings:Finding[]) {
  const components = new Map<string,number>()
  const routes = new Map<string,number>()
  for (const node of snapshot.nodes) {
    const counts = node.kind === 'component' ? components : node.kind === 'route' ? routes : null
    if (counts) counts.set(node.file,(counts.get(node.file) ?? 0)+1)
  }
  const paths = [...files.keys()].filter(file=>!example.test(file) && files.get(file)!.trim() &&
    !isHtmlShell(file,files.get(file)!)).sort(compare)
  const surface = (file:string) => components.has(file) || routes.has(file) || markup.test(file)
  // A flat app can have several screens directly under src. Pair matching CSS
  // modules with their view, but keep shared controls in their directory.
  const flat = new Set<string>()
  for (const file of paths) {
    const dir = posix.dirname(file)
    if (surface(file) && !entry.test(file) &&
      (dir === '.' || /(?:^|\/)(?:src|source|client|frontend)$/i.test(dir) || dir === scope(dir))) flat.add(stem(file))
  }
  const byArea = new Map<string,Group>()
  const byFile = new Map<string,Group>()
  for (const file of paths) {
    const key = stem(file)
    const id = flat.has(key) ? key : sourceArea(file)
    let group = byArea.get(id)
    if (!group) {
      const area:Area = {id,files:0,uiFiles:0,components:0,routes:0,findings:0,representatives:[],leading:[],reviewFiles:[]}
      group = {area,files:[],issues:[]}
      byArea.set(id,group)
    }
    group.files.push(file)
    group.area.files++
    if (surface(file) || stylesheet.test(file)) group.area.uiFiles++
    group.area.components += components.get(file) ?? 0
    group.area.routes += routes.get(file) ?? 0
    byFile.set(file,group)
  }
  const ranked = findings.map(({area:_,...f})=>{
    const group = byFile.get(f.file)
    if (!group) return f
    const result = {...f,area:group.area.id}
    group.issues.push(result)
    group.area.findings++
    return result
  })
  const groups = interleave([...byArea.values()])
  const priority = prioritize(groups,ranked)
  const affected = new Set(ranked.map(f=>f.file))
  const order = (f:string) => routes.has(f) ? 0 : entry.test(f) && surface(f) ? 1 :
    components.has(f) ? 2 : markup.test(f) ? 3 : stylesheet.test(f) ? 4 : entry.test(f) ? 5 : 6
  for (const {area,files:members} of groups) {
    members.sort((a,b)=>order(a)-order(b) || Number(affected.has(b))-Number(affected.has(a)) || compare(a,b))
    const sites = new Set([members[0]])
    if (area.leading.length) sites.add(area.leading[0].file)
    const css = members.find(f => stylesheet.test(f))
    if (css) sites.add(css)
    for (const file of members.slice(0,3)) sites.add(file)
    area.representatives = [...sites].slice(0,3)
  }
  const selected = new Set<string>()
  function add(file:string) {
    if (selected.size < 32 && byFile.has(file)) selected.add(file)
  }
  for (const item of priority.top) add(item.file)
  for (const item of priority.top) if (item.related?.length) add(item.related[0].file)
  for (let i=0;i<3;i++) {
    for (const {area} of groups) if (area.representatives[i]) add(area.representatives[i])
  }
  for (const item of priority.top) for (const site of item.related ?? []) add(site.file)
  for (const item of priority.findings) if (item.area) add(item.file)
  // Fill unused positions from all areas in rounds, including clean surfaces.
  for (let i=0; i<32 && selected.size<32; i++) {
    for (const group of groups) if (group.files[i]) add(group.files[i])
  }
  const reviewFiles = [...selected].sort(compare)
  for (const file of reviewFiles) byFile.get(file)!.area.reviewFiles.push(file)
  const areas = groups.map(group=>group.area)
  const omitted = areas.filter(a=>!a.reviewFiles.length).length
  const limits = omitted ? [omitted+(omitted === 1 ? ' source area' : ' source areas') +
    ' outside the 32-file review sample. Inspect omitted areas separately.'] : []
  const areaByFile = new Map(paths.map(file=>[file,byFile.get(file)!.area.id]))
  return {...priority,areas,reviewFiles,limits,areaByFile}
}
