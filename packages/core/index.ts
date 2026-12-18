import type { DiscoveryIndex } from '../store/index-cache.js'
import { scan } from '../discovery/source.js'
import { analyze, impact } from '../discovery/index.js'
import { auditDesign } from '../design/index.js'
import { Records } from '../../skills/design-loop/scripts/records.mjs'
import { policy } from './config.js'
import pkg from '../../package.json' with { type: 'json' }

export function scanProduct(root: string, sources?:ReturnType<typeof scan>, index?:DiscoveryIndex) {
  const settings = policy(root)
  const prepared = sources ?? scan(root,settings)
  const graph = analyze(root, settings,prepared,index)
  const design = auditDesign(root, settings,prepared)
  if (graph.sourceDigest !== design.sourceDigest || (!sources && scan(root,settings).sourceDigest!==prepared.sourceDigest))
    throw Error('Sources changed between passes. Repeat the scan.')
  const findings = [...graph.findings, ...design.findings]
  const limits = [...new Set([...graph.limits, ...design.limits])].sort()
  const blockers = findings.filter(f => f.severity === 'error' ||
    (f.severity === 'warning' && settings.failOn === 'warning')).length
  const counts = {
    files:design.stats.files, nodes:graph.nodes.length, edges:graph.edges.length,
    tokens:design.tokens.length, findings:findings.length, blockers,
    components:graph.nodes.filter(n => n.kind === 'component').length,
    stories:graph.nodes.filter(n => n.kind === 'story').length
  }
  const reasons: string[] = []
  if (findings.some(f => f.rule.startsWith('unsupported-'))) reasons.push('Unsupported syntax left files unparsed')
  if (!counts.files || !counts.nodes) reasons.push('No supported sources were analyzed')
  if (limits.length) reasons.push('Static coverage is incomplete. Inspect limits before relying on this check.')
  if (blockers) reasons.push(String(blockers) + ' findings at or above ' + settings.failOn)
  const gate = {ok:!reasons.length, failOn:settings.failOn, reasons}
  return {version:1, engine:pkg.version, sourceDigest:graph.sourceDigest, counts, gate, limits, findings,
    nodes:graph.nodes, edges:graph.edges, resolution:graph.resolution, coverageDetail:prepared.coverage, tokens:design.tokens, scales:design.scales, stats:design.stats}
}

type Observed = ReturnType<typeof scanProduct>
type Detail = 'resolution'|'coverageDetail'
export type Snapshot = Omit<Observed, Detail> & Partial<Pick<Observed, Detail>>

export function dependencies(root: string, target: string) {
  target = target.replaceAll('\\', '/').replace(/^\.\//, '')
  const graph = analyze(root, policy(root))
  if (!target || !graph.nodes.some(n => n.id === target || n.file === target))
    throw Error('No such file or node in this scan. Use scan --json for indexed IDs.')
  const issues = graph.findings.map(({rule,severity,file,line})=>({rule,severity,file,line}))
  const limits = graph.limits.slice()
  if (issues.length) limits.push('Some dependencies may be missing. Inspect source findings.')
  return {target, sourceDigest:graph.sourceDigest, affected:impact(graph, target), limits, findings:issues}
}

// Minimize what a client can pull into its context. Keep free-form procedures,
// token values, diagnostics and review text out of the read-only tool channel.
export async function query(root: string, tool: string, args: Record<string, unknown>) {
  switch (tool) {
    case 'scan': {
      const {counts, sourceDigest, limits, gate} = scanProduct(root)
      return {counts, sourceDigest, limits:limits.slice(0, 20), gate}
    }
    case 'impact': {
      const {affected, limits, findings} = dependencies(root, String(args.target))
      return {findings:findings.slice(0,20), affected:affected.slice(0,100), more:Math.max(0,affected.length-100), limits:limits.slice(0,20)}
    }
    case 'design': {
      const {stats, findings, tokens, limits} = auditDesign(root, policy(root))
      return {stats, tokens:tokens.length, limits:limits.slice(0,20), total:findings.length,
        findings:findings.slice(0,50).map(({rule,severity,file,line}) => ({rule,severity,file,line}))}
    }
    case 'recall': {
      const {matches, decisions, excluded, more} = new Records(root).recall(args.terms as string[])
      return {
        matches: matches.map(({id,score}) => ({id,score})),
        decisions: decisions.map(({id,workflow,stance,fresh,choice,why}) => ({id,workflow,stance,fresh,choice,why})),
        excluded: excluded.length,
        more
      }
    }
    case 'status': {
      const {reviews, dispatch} = new Records(root).status()
      return {total:reviews.length, dispatch:dispatch.slice(0,100).map(({id,task,kind,attempt,state}) => ({id,task,kind,attempt,state})), reviews:reviews.slice(0,100).map(({id,kind,state}) => ({id,kind,state}))}
    }
    default: throw Error('Unknown tool')
  }
}
