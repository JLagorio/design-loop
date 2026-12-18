import {replay} from './replay.js'
import {recommendations} from '../learning/reconciliation.js'
import { extractSystem, systemMarkdown } from '../design/system.js'
import { planStories } from '../storybook/index.js'
import { sourceDelta } from './delta.js'
import { loadIndex } from '../store/index-cache.js'
import { createHash } from 'node:crypto'
import pkg from '../../package.json' with { type:'json' }
import { policy, productRoot } from '../core/config.js'
import { scanProduct, type Snapshot } from '../core/index.js'
import { example } from '../discovery/examples.js'
import { resolutionDigest } from '../discovery/resolution.js'
import { readRecurrence } from '../store/index.js'
import { compareFindings } from './recurrence.js'
import { linkNativeCommands } from './native.js'
import { traceWorkflows } from './traces.js'
import { scan, type ScanOptions } from '../discovery/source.js'
import { profile } from '../profile/index.js'
import { analyzeComponents } from '../frontend/components.js'
import { analyzeArchitecture } from '../frontend/architecture.js'
import { analyzeStyles } from '../frontend/styles.js'
import { coordinate } from '../reviews/index.js'
import { Records } from '../../skills/design-loop/scripts/records.mjs'
import { planBreadth } from './breadth.js'
import { registries } from './registries.js'
import { notes, areaNotes, areaNotePath } from './notes.js'
import { renderBaseline } from './report.js'
import { persist, baselineStatus } from './persistence.js'
import type { Baseline, Finding } from './types.js'

const actions:Record<string,string> = {
  focus:'Tab through the affected control. Preserve a visible focus indicator in every theme.',
  clickable:'Compare pointer and keyboard activation. Prefer a semantic button or link with the same behavior.',
  contrast:'Measure the computed foreground and background in each theme, state and text size.',
  'tab-order':'Check the keyboard path against the reading order. Prefer natural DOM order.',
  'heading-order':'Check the rendered heading outline and correct the hierarchy.',
  'duplicate-style':'Compare cascade, states and responsive rules before consolidating these declarations.',
  'raw-color':'Compare the matching token across themes and use it only if its purpose agrees.'
}
function normalize(f:Snapshot['findings'][number]):Finding {
  if (!f.rule.startsWith('design.')) return {...f,category:'discovery',confidence:'high',
    action:'Inspect the unresolved source before relying on dependency or coverage counts.'}
  return {...f,category:'design',confidence:'medium',action:actions[f.rule.slice(7)] ??
    'Check the nearby scale value against the rendered layout before adopting an existing token.'}
}

function rank(f:Finding) {
  const priority = ['design.focus','design.clickable','design.contrast','design.tab-order','architecture.cycle',
    'architecture.shared-import','architecture.shared-io','competing-control','shared-control-bypass',
    'style.component-override','style.override','style.inline-repeat','repeated-control','repeated-jsx']
  const index = priority.indexOf(f.rule)
  return (example.test(f.file) ? 300 : 0) + ({error:0,warning:100,info:200}[f.severity]) + (index === -1 ? 50 : index)
}

function fingerprint(settings:ReturnType<typeof policy>, sources:ReturnType<typeof scan>, project:ReturnType<typeof profile>, resolution:string) {
  return createHash('sha256').update(JSON.stringify([pkg.version, settings, sources.sourceDigest, sources.limits, sources.coverage, project.digest, project.limits, resolution])).digest('hex')
}
function current(root:string) {
  const settings = policy(root)
  return fingerprint(settings,scan(root,settings),profile(root,{nodes:[],edges:[]}),resolutionDigest(root))
}
export const initStatus = (root:string) => {
  const canonical = productRoot(root)
  return baselineStatus(canonical,()=>current(canonical))
}

function plan(data:Baseline, breadth:ReturnType<typeof planBreadth>) {
  const id = 'init-' + data.digest.slice(0,20)
  const sampled = breadth.areas.filter(area=>area.reviewFiles.length)
  const chosen = [...sampled.filter(area=>area.uiFiles),...sampled.filter(area=>!area.uiFiles)].slice(0,6)
  return {version:1,id,task:id,kind:'init',author:'',roles:['engineering','design'],reviewers:{},
    goal:'Independently inspect the application across the assigned areas. Compare distinct tasks and shared UI. Report omitted areas and counterexamples. Do not select a single feature for an implementation deep dive.',
    files:breadth.reviewFiles,cases:[
      ...chosen.map(({id},i)=>({id:'area-'+(i+1),expected:'Inspect '+JSON.stringify(id)+' within the sample. Cite an entry or consumer, an observed behavior or issue, and what remains unknown. Record an explicit gap when evidence is missing.'})),
      {id:'reuse',expected:'Compare controls, shared variants and styling across the available surfaces. Check accessibility and responsive behavior independently. Report missing rendered evidence.'},
      {id:'structure',expected:'Trace dependencies and ownership across the sample. Distinguish justified exceptions from duplicated work and identify unreviewed boundaries.'}
    ]}
}

export async function dispatchInit(root:string, author?:string, engineering?:string, design?:string) {
  root = productRoot(root)
  const status = await initStatus(root)
  if (status.state !== 'current' || !('reviewPlan' in status)) throw Error('Run init on current sources before assigning a review.')
  const template = new Records(root).json(status.reviewPlan)
  if (!template.files.length) throw Error('No supported nonempty sources. Prepare a manual review for the product stack.')
  return coordinate(root,{plan:{...template,author,reviewers:{engineering,design}},write:true})
}

export async function initialize(root:string, readOnly = false, onBatch?:ScanOptions['onBatch']) {
  root = productRoot(root)
  const settings = policy(root)
  const sources = scan(root,{...settings,onBatch})
  if (!readOnly) {
    const prior=await replay(root,sources,()=>fingerprint(settings,sources,profile(root,{nodes:[],edges:[]}),resolutionDigest(root)),()=>current(root))
    if (prior) return prior
  }
  const index = await loadIndex(root)
  const snapshot = scanProduct(root,sources,index)
  if (snapshot.sourceDigest !== sources.sourceDigest) throw Error('Sources changed during init. Retry on a stable revision.')
  const project = profile(root,snapshot)
  const digest = fingerprint(settings,sources,project,snapshot.resolution?.digest ?? resolutionDigest(root))
  const workflow = traceWorkflows(sources.files,snapshot)
  linkNativeCommands(root,workflow)
  const system=extractSystem(sources.files,snapshot)
  const storyPlan=planStories(sources.files,snapshot,project)
  const components = analyzeComponents(sources.files,snapshot)
  const styles = analyzeStyles(sources.files,snapshot)
  const architecture = analyzeArchitecture(sources.files,snapshot)
  const ranked:Finding[] = snapshot.findings.map(normalize)
  for (const [category,result] of [['components',components],['styles',styles],['architecture',architecture]] as const)
    for (const f of result.findings) ranked.push({...f,category})
  ranked.sort((a,b)=>rank(a)-rank(b) || (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line-b.line))
  const breadth = planBreadth(sources.files,snapshot,ranked)
  const {areas,top,findings} = breadth
  for (const trace of workflow.traces) trace.area=breadth.areaByFile.get(trace.file)??trace.area
  const coverageDetail = sources.coverage
  const {stack,appRoots,backend,storybook} = project
  const {blockers:_, ...original} = snapshot.counts
  const counts = {...original,findings:findings.length}
  const c = components.stats, s = styles.stats, a = architecture.stats, p = project.stats
  const incomplete = snapshot.findings.some(f=>f.rule.startsWith('unsupported-'))
  const limits = [...new Set([...snapshot.limits,...project.limits,...components.limits,...styles.limits,...architecture.limits,...workflow.limits,
    ...(!s.cssFiles && !s.jsxFiles ? ['No production CSS or JSX was analyzed. A manual design assessment is required.'] : []),
    ...(!counts.files ? ['No supported UI sources. Confirm the product root or perform a manual stack review.'] : []),
    ...(incomplete ? ['Unparsed sources reduce coverage.'] : [])])].sort()
  const stages:Baseline['stages'] = []
  function staticStep(name:string, inputs:number, issues:string[], detail:string) {
    stages.push({name,state:!inputs ? 'skipped' : issues.length || incomplete || sources.limits.length ? 'partial' : 'complete',detail})
  }
  staticStep('Application scope',counts.files,sources.limits,
    qty(areas.length,'production area')+' · '+qty(areas.filter(a=>a.reviewFiles.length).length,'area')+' in the review sample. Check the coverage inventory for omissions.')
  staticStep('Product map',counts.files+p.backendFiles+p.packages,project.limits,
    [qty(p.packages,'manifest'),qty(p.backendFiles,'backend file'),qty(counts.files,'source file')].join(', ')+'. '+(stack.join(', ') || 'No framework identified.'))
  const w = workflow.stats
  staticStep('Workflow traces',w.traces,workflow.limits,
    w.traces+' entry modules · '+w.withEvents+' with events · '+w.withWrites+' with supported writes · '+w.withTests+' with test references. Runtime behavior and test outcomes are unverified.')
  if (workflow.nativeCalls.length) {
    const calls=workflow.nativeCalls
    const unique=calls.filter(c=>c.targets?.length===1).length
    staticStep('Desktop commands',calls.length,unique<calls.length?['unresolved']:workflow.limits,
      unique+' of '+calls.length+' native call sites match one Rust declaration by name. Command registration, branch selection and persistence remain unverified.')
  }
  staticStep('Component reuse',s.jsxFiles,components.limits,
    [qty(c.sharedControls,'shared control'),qty(c.styledNativeControls,'styled native control'),
      qty(c.reuseCandidates,'reuse candidate'),qty(c.repeatedPatterns,'repeated pattern')].join(', ')+'.')
  staticStep('Styling',s.cssFiles+s.jsxFiles,styles.limits,
    [qty(s.overrideCandidates,'possible override'),qty(s.importantDeclarations,'!important declaration'),
      qty(s.repeatedInlineGroups,'repeated inline group'),qty(s.oneOffClusters,'one-off cluster')].join(', ')+'.')
  staticStep('Architecture',a.modules,architecture.limits,
    [qty(a.modules,'module'),qty(a.cycles,'cycle'),qty(a.boundaryCrossings,'boundary crossing'),qty(a.mixedComponents,'mixed component'),
      qty(a.sharedWithIO,'shared module')+' with I/O'].join(', ')+'.')
  staticStep('Design signals',s.cssFiles+s.jsxFiles,snapshot.limits,
    qty(counts.tokens,'token')+'. '+qty(findings.filter(f=>f.category==='design').length,'design finding')+'. Check actual focus, contrast and layout in the product.')
  const ds=system.stats
  staticStep('Design system',ds.tokens+ds.components,system.css.errors.length || system.scripts.errors.length ? ['parse'] : [],
    ds.tokens+' distinct token names · '+ds.aliases+' alias references · '+ds.variants+' declared choices · '+
    ds.sharedComponents+' shared components · '+ds.bespokeStyles+' single-site style combinations. Check the computed cascade.')
  staticStep('Storybook inventory',storybook.state==='not-detected' ? 0 : 1,storybook.state==='invalid-index' ? ['index'] : [],
    storybook.state+' · '+qty(p.sourceStories,'source story','source stories')+', '+p.indexedStories+' indexed, '+qty(p.unlinkedComponents,'component')+' without an observed link. '+storyPlan.counts.ready+' candidates for story generation. Build freshness unknown.')
  stages.push({name:'Product investigation',state:'pending',detail:'Use survey to check source-backed host notes across '+areas.length+' production areas.'},
    {name:'Rendered experience',state:'pending',detail:'Compare distinct screens at narrow and wide widths, including keyboard use, loading, failure and recovery.'},
    {name:'Independent review',state:'pending',detail:'Assign separate design and engineering reviewers. Use status for subsequent review results.'})
  const next = !counts.files || !(s.cssFiles+s.jsxFiles) ? 'Confirm the application root and manually inspect unsupported UI sources.' :
    coverageDetail.skippedFiles || !coverageDetail.enumerationComplete ? 'Review omissions in the coverage inventory before drawing conclusions about reuse or architecture.' :
    top.length ? top[0].file+':'+top[0].line+' · '+top[0].action : 'Compare representative user journeys in an approved preview at narrow and wide widths.'
  const data:Baseline = {version:1,engine:pkg.version,digest,sourceDigest:snapshot.sourceDigest,counts,areas,coverageDetail,workflow,
    stats:{components:c,styles:s,architecture:a,profile:p,system:ds,storyPlan:storyPlan.counts},stack,appRoots,backend,storybook,stages,findings,limits,next}
  const review = plan(data,breadth)
  const coverage = !counts.files || !(s.cssFiles+s.jsxFiles) ? 'unsupported' : limits.length ? 'partial' : 'scanned'
  const previous = await readRecurrence(root)
  const {history,report:changes} = compareFindings(data,sources.files,previous)
  const {revision,delta}=await sourceDelta(root,digest,project.digest,sources,snapshot,breadth.areaByFile,previous?.digest)
  // Imported tests appear in the reverse graph. Browser tests often visit a route without importing it.
  if (delta.mode==='compared') {
    const touched=new Set(delta.affected)
    const tests=new Set(delta.tests)
    for (const trace of workflow.traces) if (touched.has(trace.file))
      for (const check of trace.tests) if (check.match==='route-visit') tests.add(check.file)
    delta.tests=[...tests].sort()
  }
  const learning = recommendations(root,data,changes)
  const result = {...data,learning,delta,indexing:index.stats,workflow,changes,coverage,coverageDetail,areas,top,reviewId:review.id,readOnly}
  const verify = () => {
    if (current(root) !== digest) throw Error('Product changed during init. Retry on a stable revision.')
  }
  if (readOnly) { verify(); return {...result,saved:null} }
  const {nodes,edges,tokens,scales} = snapshot
  const outputs:Record<string,string> = notes(data,snapshot,project,sources.files)
  outputs['DESIGN.md']+='\n'+systemMarkdown(system)+'\n\n## Storybook plan\n\n'+storyPlan.counts.ready+
    ' components have enough static information to propose a story. Review the [state plan](storybook/plan.json) before generating fixtures.\n'
  // Root notes can belong to the owner. Keep a complete, current linked edition as well.
  for (const [name,body] of Object.entries(outputs)) {
    outputs['reports/current/'+name] = body.replace(/\]\((?=(?:\.\.|areas|audits|backlog|design-system|intelligence|reports|storybook)\/)/g,'](../../')
  }
  Object.assign(outputs,areaNotes(data,snapshot,project,sources.files))
  outputs['learning/recommendations.json']=JSON.stringify({...learning,digest},null,2)+'\n'
  outputs['design-system/catalog.json']=JSON.stringify({...system,digest},null,2)+'\n'
  outputs['storybook/plan.json']=JSON.stringify({version:1,digest,engine:pkg.version,verification:'not-run',...storyPlan},null,2)+'\n'
  outputs['intelligence/workflow-traces.json'] = JSON.stringify({...workflow,digest},null,2)+'\n'
  outputs['backlog/recurrence.json'] = JSON.stringify(changes,null,2)+'\n'
  for (const [name,body] of Object.entries(registries(data,snapshot,project,sources.files))) {
    outputs[name] = JSON.stringify(body,null,2)+'\n'
  }
  const unparsed = new Set(snapshot.findings.filter(f=>f.rule.startsWith('unsupported-')).map(f=>f.file))
  const {targets:_targets,...resolution} = snapshot.resolution ?? {targets:{}}
  outputs['audits/coverage.json'] = JSON.stringify({
    version:1,engine:pkg.version,digest,sourceDigest:snapshot.sourceDigest,coverage,...coverageDetail,productionAreas:areas.map(a=>({...a,page:areaNotePath(a.id)})),limits,
    resolution,revision,delta,omitted:sources.omitted,
    included:sources.included.map(item=>({...item,area:breadth.areaByFile.get(item.file),status:unparsed.has(item.file)?'unsupported-syntax':
      /\.(vue|svelte|html)$/i.test(item.file)?'limited-markup':'indexed'})),
    reviewSample:{limits:breadth.limits,files:review.files,areas:areas.filter(a=>a.reviewFiles.length).map(a=>a.id),verification:'pending'}
  },null,2)+'\n'
  verify()
  const saved = await persist(root,snapshot,digest,{
    report:renderBaseline(data),baseline:JSON.stringify(data),
    graph:JSON.stringify({digest,nodes,edges,tokens,scales,cycles:architecture.cycles}),
    profile:JSON.stringify(project),backlog:JSON.stringify({digest,top,findings}),reviewPlan:JSON.stringify(review)
  },outputs,{dashboard:renderBaseline({...data,changes}),history,expected:previous?.digest,index})
  return {...result,saved}
}

function qty(n:number, one:string, many = one + 's') {
  return n + ' ' + (n === 1 ? one : many)
}

export function describe(data:Awaited<ReturnType<typeof initialize>>) {
  const c = data.counts
  const scope = data.coverageDetail
  const changes = data.changes.counts
  const severe = data.findings.filter(f=>f.severity==='error' && !data.top.includes(f)).length
  const skipped = scope.areas.filter(a=>a.skippedFiles).sort((a,b)=>b.skippedFiles-a.skippedFiles)
  return [
    'Design Loop '+data.engine+' · '+(data.readOnly ? 'Read-only audit' : 'Init')+' · Static coverage '+data.coverage,
    [qty(c.files,'source'),qty(c.components,'component'),qty(c.stories,'story','stories'),qty(c.tokens,'token'),qty(c.findings,'finding')].join(' · '),
    'Source coverage · '+scope.scannedFiles+' of '+scope.eligibleFiles+' eligible files indexed · '+qty(scope.skippedFiles,'file')+' omitted'+
      (scope.enumerationComplete ? '' : ' · directory enumeration incomplete'),
    'Batches · '+(scope.batches?.length ?? 0)+' · '+(scope.batches?.filter(b=>b.oversized).length ?? 0)+' oversized files scanned individually',
    'Incremental discovery · '+data.indexing.reused+' reused · '+data.indexing.parsed+' parsed · '+data.indexing.removed+' removed · '+data.indexing.invalid+' invalidated',
    ...(data.delta.mode==='compared' ? ['Last transition · '+data.delta.edited.length+' edited · '+data.delta.added.length+
      ' added · '+data.delta.removed+' left scope · '+data.delta.areas.length+' potentially affected areas · '+data.delta.tests.length+' related tests'] : []),
    'Learning · '+data.learning.stats.patterns+' patterns · '+data.learning.stats.recurrent+' recurrent · '+data.learning.stats.conflicts+' conflicts · '+data.learning.stats.active+' active lessons',
    'Findings · '+data.changes.mode+' · '+changes.new+' new · '+changes.persisting+' persisting · '+changes.noLongerObserved+' absent · '+changes.reappeared+' reappeared · '+changes.unknown+' unknown',
    'Area sample · '+(data.areas.filter(a=>a.reviewFiles.length).slice(0,12).map(a=>a.id+' ('+a.findings+')').join(', ') || 'No production areas sampled'),
    ...skipped.slice(0,6).map(a=>'Partial · '+a.area+' · '+a.scannedFiles+' of '+a.eligibleFiles+' files'),
    ...(scope.skippedFiles || !scope.enumerationComplete ? ['Incomplete coverage. Zero matches cannot establish absence across the application.'] : []),
    ...(severe ? [qty(severe,'additional error')+' in the full backlog.'] : []),
    ...data.stages.map(s=>s.name+' ['+s.state+']  '+s.detail),
    ...data.limits.slice(0,8).map(s=>'Limit · '+s),
    ...data.top.map((f,i)=>(i+1)+'. '+f.file+':'+f.line+' · '+f.rule+' ('+f.confidence+')\n   '+f.message+
      (f.related?.length ? ' Compare '+f.related[0].file+':'+f.related[0].line+'.' : '')+'\n   '+f.action),
    ...(data.top.length ? [] : ['Next · '+data.next]),
    ...(data.saved ? [(data.saved.reused?'Reused':'Saved')+' report · '+data.saved.report,
      'Product map · '+qty(data.saved.files.length,'file')+' and '+data.saved.state+
        (data.saved.preserved.length ? ' · Preserved owner notes '+data.saved.preserved.join(', ') : ''),
      'Current notes · '+data.saved.notes+' · '+data.areas.length+' area pages',
      'Static baseline saved. Run survey for pending product investigation. Collect independent reviews, then run finish --write --require-complete. Check rendering separately.',
      'Design system · .design-loop/design-system/catalog.json · Storybook plan · .design-loop/storybook/plan.json',
      'Workflow traces · '+data.saved.traces,'Finding history · '+data.saved.recurrence,
      'Coverage · '+data.saved.coverage,'Baseline · '+data.saved.baseline,'Inventory · '+data.saved.graph,'Profile · '+data.saved.profile,
      'Backlog · '+data.saved.backlog,'Review plan · '+data.saved.reviewPlan,'Review ID · '+data.reviewId] : ['Read only · No files written.'])
  ].join('\n')
}
