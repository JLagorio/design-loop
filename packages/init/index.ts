import { createHash } from 'node:crypto'
import pkg from '../../package.json' with { type:'json' }
import { policy } from '../core/config.js'
import { scanProduct, type Snapshot } from '../core/index.js'
import { example } from '../discovery/examples.js'
import { scan } from '../discovery/source.js'
import { profile } from '../profile/index.js'
import { analyzeComponents } from '../frontend/components.js'
import { analyzeArchitecture } from '../frontend/architecture.js'
import { analyzeStyles } from '../frontend/styles.js'
import { coordinate } from '../reviews/index.js'
import { Records } from '../../skills/design-loop/scripts/records.mjs'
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

// Keep the short list useful even if one noisy rule repeats hundreds of times.
function shortlist(findings:Finding[]) {
  const top:Finding[] = []
  for (const f of findings) {
    if (!top.some(g => g.rule === f.rule)) top.push(f)
    if (top.length === 3) break
  }
  return top
}

function fingerprint(settings:ReturnType<typeof policy>, sources:ReturnType<typeof scan>, project:ReturnType<typeof profile>) {
  return createHash('sha256').update(JSON.stringify([pkg.version, settings, sources.sourceDigest, sources.limits, project.digest, project.limits])).digest('hex')
}
function current(root:string) {
  const settings = policy(root)
  return fingerprint(settings,scan(root,settings),profile(root,{nodes:[],edges:[]}))
}
export const initStatus = (root:string) => baselineStatus(root,()=>current(root))

function plan(data:Baseline, sources:Map<string,string>) {
  const selected = new Set<string>()
  function add(file:string) {
    if (selected.size < 32 && sources.get(file)?.length) selected.add(file)
  }
  for (const item of shortlist(data.findings)) {
    add(item.file)
    for (const site of item.related ?? []) add(site.file)
  }
  for (const file of sources.keys()) if (/(?:^|\/)(?:app|index|main|routes?)\.[jt]sx?$/i.test(file)) add(file)
  for (const item of data.findings) add(item.file)
  for (const file of sources.keys()) add(file)
  const id = 'init-' + data.digest.slice(0,20)
  return {version:1,id,task:id,kind:'init',author:'',roles:['engineering','design'],reviewers:{},
    goal:'Independently trace one actual workflow within these files. Identify the most consequential issue, evidence, counterexample and smallest safe improvement.',
    files:[...selected].sort(),cases:[
      {id:'workflow',expected:'A real entry point, intended outcome, failure state and recovery are traceable. Unobserved behavior stays explicitly unverified.'},
      {id:'reuse',expected:'Compare a control and its styling with an existing implementation or explain why there is no equivalent. Check keyboard and responsive behavior.'},
      {id:'structure',expected:'Trace dependencies and state ownership. Distinguish justified local exceptions from duplicate responsibilities.'}
    ]}
}

export async function dispatchInit(root:string, author?:string, engineering?:string, design?:string) {
  const status = await initStatus(root)
  if (status.state !== 'current' || !('reviewPlan' in status)) throw Error('Run init on current sources before assigning a review.')
  const template = new Records(root).json(status.reviewPlan)
  if (!template.files.length) throw Error('No supported nonempty sources. Prepare a manual review for the product stack.')
  return coordinate(root,{plan:{...template,author,reviewers:{engineering,design}},write:true})
}

export async function initialize(root:string, readOnly = false) {
  const settings = policy(root)
  const snapshot = scanProduct(root)
  const sources = scan(root,settings)
  if (snapshot.sourceDigest !== sources.sourceDigest) throw Error('Sources changed during init. Retry on a stable revision.')
  const project = profile(root,snapshot)
  const digest = fingerprint(settings,sources,project)
  const components = analyzeComponents(sources.files,snapshot)
  const styles = analyzeStyles(sources.files,snapshot)
  const architecture = analyzeArchitecture(sources.files,snapshot)
  const findings:Finding[] = snapshot.findings.map(normalize)
  for (const [category,result] of [['components',components],['styles',styles],['architecture',architecture]] as const)
    for (const f of result.findings) findings.push({...f,category})
  findings.sort((a,b)=>rank(a)-rank(b) || (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line-b.line))
  const {stack,appRoots,backend,storybook} = project
  const {blockers:_, ...original} = snapshot.counts
  const counts = {...original,findings:findings.length}
  const c = components.stats, s = styles.stats, a = architecture.stats, p = project.stats
  const incomplete = snapshot.findings.some(f=>f.rule.startsWith('unsupported-'))
  const limits = [...new Set([...snapshot.limits,...project.limits,...components.limits,...styles.limits,...architecture.limits,
    ...(!s.cssFiles && !s.jsxFiles ? ['No production CSS or JSX was analyzed. A manual design assessment is required.'] : []),
    ...(!counts.files ? ['No supported UI sources. Confirm the product root or perform a manual stack review.'] : []),
    ...(incomplete ? ['Unparsed sources reduce coverage.'] : [])])].sort()
  const stages:Baseline['stages'] = []
  function staticStep(name:string, inputs:number, issues:string[], detail:string) {
    stages.push({name,state:!inputs ? 'skipped' : issues.length || incomplete || sources.limits.length ? 'partial' : 'complete',detail})
  }
  staticStep('Product map',counts.files+p.backendFiles+p.packages,project.limits,
    [qty(p.packages,'manifest'),qty(p.backendFiles,'backend file'),qty(counts.files,'source file')].join(', ')+'. '+(stack.join(', ') || 'No framework identified.'))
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
  staticStep('Storybook inventory',storybook.state==='not-detected' ? 0 : 1,storybook.state==='invalid-index' ? ['index'] : [],
    storybook.state+' · '+qty(p.sourceStories,'source story','source stories')+', '+p.indexedStories+' indexed, '+qty(p.unlinkedComponents,'component')+' without an observed link. Build freshness unknown.')
  stages.push({name:'Rendered experience',state:'pending',detail:'Exercise a primary workflow at narrow and wide widths, including keyboard input, failure and recovery.'},
    {name:'Independent review',state:'pending',detail:'Assign separate design and engineering reviewers. Use status for subsequent review results.'})
  const top = shortlist(findings)
  const next = !counts.files || !(s.cssFiles+s.jsxFiles) ? 'Confirm the application root and manually inspect unsupported UI sources.' :
    top.length ? top[0].file+':'+top[0].line+' · '+top[0].action : 'Check the main user journey in an approved preview at narrow and wide widths.'
  const data:Baseline = {version:1,engine:pkg.version,digest,sourceDigest:snapshot.sourceDigest,counts,
    stats:{components:c,styles:s,architecture:a,profile:p},stack,appRoots,backend,storybook,stages,findings,limits,next}
  const review = plan(data,sources.files)
  const coverage = !counts.files || !(s.cssFiles+s.jsxFiles) ? 'unsupported' : limits.length ? 'partial' : 'scanned'
  const result = {...data,coverage,top,reviewId:review.id,readOnly}
  if (readOnly) return {...result,saved:null}
  if (current(root) !== digest) throw Error('Product changed during init. Retry on a stable revision.')
  const {nodes,edges,tokens,scales} = snapshot
  const saved = await persist(root,snapshot,digest,{
    report:renderBaseline(data),baseline:JSON.stringify(data),
    graph:JSON.stringify({digest,nodes,edges,tokens,scales,cycles:architecture.cycles}),
    profile:JSON.stringify(project),backlog:JSON.stringify({digest,top,findings}),reviewPlan:JSON.stringify(review)
  })
  return {...result,saved}
}

function qty(n:number, one:string, many = one + 's') {
  return n + ' ' + (n === 1 ? one : many)
}

export function describe(data:Awaited<ReturnType<typeof initialize>>) {
  const c = data.counts
  return [
    'Design Loop '+data.engine+' · '+(data.readOnly ? 'Read-only audit' : 'Init')+' · Static coverage '+data.coverage,
    [qty(c.files,'source'),qty(c.components,'component'),qty(c.stories,'story','stories'),qty(c.tokens,'token'),qty(c.findings,'finding')].join(' · '),
    ...data.stages.map(s=>s.name+' ['+s.state+']  '+s.detail),
    ...data.limits.slice(0,8).map(s=>'Limit · '+s),
    ...data.top.map((f,i)=>(i+1)+'. '+f.file+':'+f.line+' · '+f.rule+' ('+f.confidence+')\n   '+f.message+
      (f.related?.length ? ' Compare '+f.related[0].file+':'+f.related[0].line+'.' : '')+'\n   '+f.action),
    ...(data.top.length ? [] : ['Next · '+data.next]),
    ...(data.saved ? [(data.saved.reused?'Reused':'Saved')+' report · '+data.saved.report,
      'Baseline · '+data.saved.baseline,'Inventory · '+data.saved.graph,'Profile · '+data.saved.profile,
      'Backlog · '+data.saved.backlog,'Review plan · '+data.saved.reviewPlan,'Review ID · '+data.reviewId] : ['Read only · No files written.'])
  ].join('\n')
}
