import {posix} from 'node:path'
import {policy} from '../core/config.js'
import {cssBlocks} from '../design/collect.js'
import {fingerprint} from '../design/fingerprint.js'
import {analyze} from '../discovery/index.js'
import {ProductionFiles} from '../discovery/examples.js'
import {scan} from '../discovery/source.js'
import {profile} from '../profile/index.js'
import {analyzeComponents} from './components.js'
import {analyzeStyles} from './styles.js'
import {pickerPeers} from './picker-peers.js'
import {stylePeers} from './style-peers.js'
import {workflowPeers} from './workflow-peers.js'
import type {Peer,Site} from './peer-types.js'

function packageOf(file:string,owners:Set<string>) {
  const workspace=/^(?:apps|packages|clients|libs)\/[^/]+(?=\/)/i.exec(file)?.[0]
  for (let dir=posix.dirname(file);dir!=='.';dir=posix.dirname(dir)) {
    if (owners.has(dir) || dir===workspace) return dir
  }
  return '.'
}

function sameStyles(files:Map<string,string>,targets:Set<string>,limits:Set<string>):Peer[] {
  if (![...targets].some(f=>f.endsWith('.css'))) return []
  const repeated=new Map<string,Site[]>()
  for (const file of files.keys()) {
    if (!file.endsWith('.css')) continue
    try {
      cssBlocks(file,files.get(file)!,block=>{
        if (!block.topLevel || !block.selector || block.styles.some(s=>s.prop.startsWith('--')) ||
            new Set(block.styles.map(s=>s.prop)).size<4) return
        const id=fingerprint(block.styles.map(s=>[s.prop,s.value,!!s.important]))
        if (!repeated.has(id)) repeated.set(id,[])
        repeated.get(id)!.push({file,line:block.line})
      })
    } catch {limits.add('Some CSS could not be parsed. Check the stylesheets manually.')}
  }
  const findings:Peer[]=[]
  for (const sites of repeated.values()) {
    if (!sites.some(s=>targets.has(s.file)) || new Set(sites.map(s=>s.file)).size<2) continue
    findings.push({rule:'design.duplicate-style',sites,
      observation:'The same ordered CSS declarations appear in '+sites.length+' rules.',
      check:'Compare computed styles, themes and states. Check for an existing variant or token before extracting a shared rule.',
      exception:'Keep independent rules if the cascade, breakpoints or intended behavior differ.'})
  }
  return findings
}

// Include unrelated peers without turning every entry in the full audit into
// a to-do. Use import edges for nearby styles, callers and evidence, never as
// the sole way to find alternative implementations.
export function peers(root:string,path:string) {
  const target=path.replaceAll('\\','/').replace(/^\.\//,'')
  const settings=policy(root)
  const sources=scan(root,settings)
  const graph=analyze(root,settings,sources)
  const project=profile(root,graph)
  const owners=new Set(project.manifests.filter(f=>posix.basename(f)==='package.json').map(f=>posix.dirname(f)))
  if (!sources.files.has(target)) throw Error('Choose an indexed production source relative to the product root.')
  const scope=packageOf(target,owners)
  const files=new ProductionFiles(sources.files,file=>packageOf(file,owners)===scope)
  if (!files.has(target)) throw Error('Choose a production file rather than a test, story or example.')
  const local={nodes:graph.nodes.filter(n=>files.has(n.file)),edges:graph.edges.filter(e=>files.has(e.from)),resolution:graph.resolution}
  const styles=analyzeStyles(files,local)
  const components=analyzeComponents(files,local)
  const limits=new Set([...graph.limits,...styles.limits,...components.limits,...project.limits])
  if (sources.coverage.skippedFiles || !sources.coverage.enumerationComplete) limits.add('Incomplete source coverage. Inspect missing inputs manually.')
  if (graph.findings.some(f=>files.has(f.file) && f.rule.startsWith('unsupported-')))
    limits.add('Unsupported source syntax. Check skipped controls manually.')
  const targets=new Set([target])
  for (const edge of local.edges)
    if (edge.from===target && edge.kind==='imports' && edge.to.endsWith('.css') && files.has(edge.to)) targets.add(edge.to)
  const findings=[...pickerPeers(files,target),...stylePeers(files,target),...workflowPeers(files,target),...sameStyles(files,targets,limits)]
  for (const f of [...styles.findings,...components.findings]) {
    // The general audit's literal signature ignores control roles. Leave
    // comparisons between native controls to the stricter role-aware matcher.
    if (f.rule==='repeated-control') continue
    const sites=[{file:f.file,line:f.line},...(f.related??[])]
    if (!sites.some(s=>targets.has(s.file)) || sites.some(s=>!files.has(s.file))) continue
    findings.push({rule:f.rule,sites,observation:f.message,check:f.action,
      exception:f.rule.startsWith('style.')?'Check the actual theme and layout before replacing a value.':
        'Check differing actions, selection rules, keyboard and recovery behavior before recommending reuse.'})
  }
  const priority=new Map([...targets].map(file=>[file,0]))
  for (const finding of findings) {
    finding.sites.sort((a,b)=>Number(targets.has(b.file))-Number(targets.has(a.file)))
    // Frequent utilities can otherwise bury tests of the control itself.
    if (finding.rule!=='style.arbitrary') for (const site of finding.sites)
      if (!priority.has(site.file)) priority.set(site.file,priority.size)
  }
  const tests=new Map<string,number>(),callers=new Set<string>(),boundaries=new Set<string>()
  const moduleOf=new Map(graph.nodes.map(n=>[n.id,n.file]))
  for (const {kind,from,to:id} of graph.edges) {
    if (kind!=='imports') continue
    const to=moduleOf.get(id)
    if (!to) continue
    if (from===target && sources.files.has(to) && packageOf(to,owners)!==scope) boundaries.add(to)
    if (to===target && packageOf(from,owners)!==scope) boundaries.add(from)
    if (!priority.has(to) || packageOf(from,owners)!==scope) continue
    if (/(?:^|\/)(?:__tests__|tests?|specs?|e2e|cypress)\/|\.(?:test|spec|e2e|cy)\./i.test(from)) tests.set(from,Math.min(tests.get(from)??Infinity,priority.get(to)!))
    if (to===target && files.has(from) && from!==target) callers.add(from)
  }
  if (scan(root,settings).sourceDigest!==sources.sourceDigest || profile(root,{nodes:[],edges:[]}).digest!==project.digest)
    throw Error('Sources changed. Repeat the peer comparison on the current revision.')
  return {target,scope,boundaries:[...boundaries].sort(),sourceDigest:sources.sourceDigest,productionFiles:files.size,findings,
    tests:[...tests.keys()].sort((a,b)=>tests.get(a)!-tests.get(b)! || a.localeCompare(b)),callers:[...callers].sort(),limits:[...limits].sort()}
}

function sample(sites:Site[]) {
  const first=new Map<string,Site>()
  const rest:Site[]=[]
  for (const site of sites) {
    if (first.has(site.file)) rest.push(site)
    else first.set(site.file,site)
  }
  return [...first.values(),...rest].slice(0,5).map(s=>s.file+':'+s.line).join(' · ')+(sites.length>5?' · '+(sites.length-5)+' more':'')
}

export function describePeers(result:ReturnType<typeof peers>) {
  const {target,productionFiles,findings,tests,callers,boundaries,limits}=result
  const rules=new Map<string,Peer>()
  for (const item of findings) if (!rules.has(item.rule)) rules.set(item.rule,item)
  const shown=[...rules.values()].slice(0,6)
  return [
    target+' · '+productionFiles+' production files in the same package · '+findings.length+' possible patterns or exceptions',
    ...shown.flatMap(f=>[f.rule+' · '+f.observation,
      sample(f.sites),
      f.check+' '+f.exception]),
    ...(boundaries.length?['Check package boundaries separately · '+boundaries.slice(0,4).join(', ')]:[]),
    ...(callers.length?['Callers · '+callers.slice(0,4).join(', ')]:[]),
    ...(tests.length?['Check assertions · '+tests.slice(0,5).join(', ')]:[]),
    ...(limits.length?['Limits · '+limits.slice(0,2).join(' ')]:[]),
    (findings.length?'Verify the cited behavior and check for exceptions':'Search other implementations manually')+
      ' before deciding. Use --json for all sites, tests and limits.'
  ].join('\n')
}
