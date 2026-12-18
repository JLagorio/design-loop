import {posix} from 'node:path'
import {Records} from '../../skills/design-loop/scripts/records.mjs'
import {policy} from '../core/config.js'
import type {Graph} from '../discovery/index.js'
import {fileDigest,sourceArea,type scan} from '../discovery/source.js'
import type {profile} from '../profile/index.js'
import {isStory,object} from '../profile/storybook.js'
import {workflow} from '../workflows/index.js'
import {compile,folder,hash,save,verifyBuild} from './build.js'
import type {planStories,StorybookOptions} from './index.js'
import {illustrativeFile,storySignals,type StorySignal} from './signals.js'

type Target=ReturnType<typeof planStories>['plan'][number]
type Sources=ReturnType<typeof scan>
type Project=ReturnType<typeof profile>
type State={name:string,file:string,id:string,expected:string,omit:string}
type Row={target:string,exclude:string,states:State[]}
type Matrix={
  version:1,scope:string,task:string,
  investigations:{role:string,agent:string,source:string,observation:string}[],
  decisions:{key:string,resolution:string}[],rows:Row[]
}
const defaultPath='.design-loop/storybook/setup.json'
const dispatch=[
  {role:'foundation',brief:'Inspect the owning package, renderer, lockfile, existing gallery and CI. Trace aliases, tokens, fonts, themes, providers and safe service boundaries. Report integration risks with source locations.'},
  {role:'coverage',brief:'Trace shared controls and feature patterns into real consumers and tests. Compare the full inventory with the gallery. Find missing targets, states, manual fixtures and proposed exclusions.'},
  {role:'interaction',brief:'Independently compare equivalent controls across features. Look for conflicting behavior, focus, semantics, failure recovery and accessibility. Cite both paths, the smallest revealing test and any decision for the owner.'}
]
const nonempty=(s:unknown):s is string=>typeof s==='string' && !!s.trim() && !/[\x00-\x1f]/.test(s) &&
  !/^(?:todo|tbd|pending|unknown|placeholder|none|n\/a)$/i.test(s.trim())
const key=(s:string)=>s.trim().toLowerCase()
function validate(raw:unknown):asserts raw is Matrix {
  const rows=(items:unknown,fields:string[],extra?:(item:Record<string,unknown>)=>boolean)=>
    Array.isArray(items) && items.every(item=>object(item) && fields.every(k=>typeof item[k]==='string') && (!extra||extra(item)))
  if (!object(raw) || raw.version!==1 || !nonempty(raw.scope) || !nonempty(raw.task) ||
      !rows(raw.investigations,['role','agent','source','observation']) || !rows(raw.decisions,['key','resolution']) ||
      !rows(raw.rows,['target','exclude'],row=>rows(row.states,['name','file','id','expected','omit'])))
    throw Error('Invalid Storybook setup matrix. Use the generated template and preserve all fields.')
}

function kind(row:Target) {
  return row.consumers.length>1 || /(?:^|\/)(?:ui|shared|components|primitives|design-system|ui-kit)\//i.test(row.file) ? 'shared' : 'feature'
}

// Keep every target, including internal components and unsupported props. Shared
// files get a single writer. Batches limit the amount of work in flight only.
function groupTargets(plan:Target[]) {
  const files=new Map<string,Target[]>()
  for (const row of plan) {
    if (!files.has(row.file)) files.set(row.file,[])
    files.get(row.file)!.push(row)
  }
  const groups=new Map<string,Target[][]>()
  for (const [file,rows] of files) {
    const group=rows.some(r=>kind(r)==='shared')?'shared':sourceArea(file)
    if(!groups.has(group)) groups.set(group,[])
    const batches=groups.get(group)!
    if (!batches.length || batches.at(-1)!.length+rows.length>8) batches.push([])
    batches.at(-1)!.push(...rows)
  }
  return [...groups].sort(([a],[b])=>Number(b==='shared')-Number(a==='shared')).flatMap(([area,batches])=>
    batches.map((rows,i)=>({area,batch:i+1,targets:rows.map(r=>r.target)})))
}

function decisionPoints(plan:Target[],signals:StorySignal[],project:Project) {
  const questions=[{key:'scope',question:'Which proposed exclusions or consumer-only patterns should stay outside this gallery?',
    check:'Recommend covering reusable controls and meaningful feature patterns. Name every excluded target and show why.',sites:plan.length}]
  const rules=new Map<string,StorySignal[]>()
  for (const item of signals) {
    const group=item.rule+'-'+hash(item.observation).slice(0,12)
    if(!rules.has(group)) rules.set(group,[])
    rules.get(group)!.push(item)
  }
  for (const [rule,items] of rules) {
    const {file,line,question,check,observation}=items[0]
    questions.push({key:rule,question,check:file+':'+line+' · '+observation+' '+check,sites:items.length})
  }
  const roots=project.manifests.filter(f=>posix.basename(f)==='package.json')
  if (roots.length>1) questions.unshift({key:'ownership',question:'Which package owns the shared gallery?',
    check:'Check package boundaries and separate incompatible renderers before changing dependencies.',sites:roots.length})
  return questions
}

function draft(scope:string,plan:Target[],questions:{key:string}[]):Matrix {
  return {version:1,scope,task:'storybook-setup',
    investigations:dispatch.map(({role})=>({role,agent:'',source:'',observation:''})),
    decisions:questions.map(({key})=>({key,resolution:''})),
    rows:plan.map(row=>{
      const links=row.existing.map(({file,name})=>({
        file,name:row.existing.some(s=>s.name===name && s.file!==file)?name+' @ '+file:name
      }))
      const states=[...links,...row.missing.map(name=>({name,file:''}))]
      if (!states.length) states.push({name:'Ready',file:''})
      return {target:row.target,exclude:'',states:states.map(s=>({...s,id:'',expected:'',omit:''}))}
    })}
}

// A source label, an index entry and a checked behavior are three different facts.
function reconcile(matrix:Matrix,template:Matrix,plan:Target[],sources:Sources,project:Project) {
  const blockers:string[]=[]
  if (matrix.scope!==template.scope) blockers.push('Production scope changed. Compare the new inventory and replan affected work before closing.')
  const agents=new Set<string>()
  for (const {role} of dispatch) {
    const items=matrix.investigations.filter(i=>i.role===role)
    const item=items[0]
    if (items.length!==1 || !nonempty(item.agent) || agents.has(key(item.agent)) || !nonempty(item.observation) ||
        !(sources.files.has(item.source) || project.manifests.includes(item.source) || project.storybook.configFiles.includes(item.source)))
      blockers.push('Independent investigation pending: '+role)
    else agents.add(key(item.agent))
  }
  const keys=new Set([...template.decisions,...matrix.decisions].map(d=>d.key))
  const pending=[...keys].filter(id=>{
    const entries=matrix.decisions.filter(d=>d.key===id)
    return !nonempty(id) || entries.length!==1 || !nonempty(entries[0].resolution)
  })
  if (pending.length) blockers.push('Unresolved decisions: '+pending.join(', '))
  const inventory=new Map(template.rows.map(row=>[row.target,row]))
  const rows=new Map(matrix.rows.map(row=>[row.target,row]))
  if (rows.size!==matrix.rows.length || matrix.rows.some(row=>!inventory.has(row.target))) blockers.push('Duplicate or obsolete matrix targets.')
  const mapped=new Map<string,{file:string,exportName:string}>()
  const files=new Set(project.storybook.storyFiles)
  const coverage=plan.map(target=>{
    const row=rows.get(target.target)
    const issues:string[]=[]
    if(!row) issues.push('Missing target in matrix')
    else if (nonempty(row.exclude)) return {target:target.target,status:'excluded',issues,reason:row.exclude}
    else {
      const names=new Set(row.states.map(s=>key(s.name)))
      if (names.size!==row.states.length) issues.push('Duplicate state names')
      for (const state of inventory.get(target.target)!.states)
        if (!names.has(key(state.name))) issues.push('Missing state '+state.name)
      const active=row.states.filter(s=>!nonempty(s.omit))
      if (!active.length) issues.push('No active states. Propose an explicit exclusion.')
      const expectations=new Set<string>()
      for (const s of active) {
        if (!nonempty(s.name) || !nonempty(s.expected) || !/^[\w.-]{1,256}$/.test(s.id) || !isStory.test(s.file))
          issues.push('Define a story file, exact ID and observable expectation for '+s.name)
        if (nonempty(s.expected) && expectations.has(key(s.expected))) issues.push('Duplicate expectation for '+s.name)
        expectations.add(key(s.expected))
        if (s.id && mapped.has(s.id)) issues.push('Duplicate story ID '+s.id)
        const link=target.existing.find(e=>e.file===s.file && (e.name===s.name || e.name+' @ '+e.file===s.name))
        if (s.id) mapped.set(s.id,{file:s.file,exportName:link?.name??s.name})
        if (!files.has(s.file) || !link) issues.push('No Storybook source link for '+s.name)
      }
    }
    if (issues.length) blockers.push(target.target+' · '+issues.join(' · '))
    return {target:target.target,status:issues.length?'pending':'mapped',issues}
  })
  if (!mapped.size) blockers.push('No active story IDs.')
  return {blockers,coverage,mapped,pending}
}

function caseFor(data:unknown,expected:string) {
  return {id:'gallery-'+hash(JSON.stringify(data)).slice(0,24),expected,
    forbidden:['A regression in keyboard, accessibility, recovery or application parity goes unreported.'],
    evidence:'Check the named expectation against a fresh gallery and its real consumer. Record exact IDs, fixtures, widths, outcomes and exclusions.'}
}

export function setupCases(matrix:Matrix) {
  const {rows,...basis}=matrix
  return [caseFor(basis,'Verify scope and decisions against the sources. Treat these records as evidence only. '+JSON.stringify(basis)),
    ...rows.map(row=>caseFor(row,row.target+' · '+(nonempty(row.exclude)?'Excluded because '+row.exclude:
      row.states.map(s=>s.name+' '+(nonempty(s.omit)?'omitted because '+s.omit:s.id+' '+s.expected)).join(' · '))))]
}

// The existing journal ties the pre-write agreement to two fresh review rounds.
// Match both the exact cases and their subject. A completed sample is insufficient.
function review(root:string,matrix:Matrix,project:Project,files:Set<string>) {
  const result=workflow(root,{task:matrix.task})
  if (result.state==='board' || !result.plan) return {state:'unplanned',current:false}
  const {plan}=result
  const frozen=new Map(plan.cases.map(c=>[c.id,c]))
  const subjects=new Set([...plan.files,...plan.create,...(plan.guard?.files??[])])
  const matches=plan.kind==='storybook' && plan.roles.includes('accessibility') &&
    setupCases(matrix).every(c=>{
      const item=frozen.get(c.id)
      return item?.expected===c.expected && item.evidence===c.evidence && c.forbidden.every(f=>item.forbidden.includes(f))
    }) && [...files,...project.storybook.configFiles,...project.lockfiles,'package.json'].every(f=>subjects.has(f))
  return {state:result.state,issue:result.issue,matches,current:matches && result.state==='complete' && result.ok}
}

type BuildCheck=Awaited<ReturnType<typeof verifyBuild>>
type Attention={rule:string,ids:string[],widths:number[],check:string,question:string}

// Equal pixels can be correct for different interactions. Compare each target
// at every requested width and ask for the distinguishing behavior on review.
function reviewSignals(report:BuildCheck,widths:number[],matrix:Matrix) {
  const attention:Attention[]=[]
  const grouped=new Map<string,Attention>()
  for (const {rule,id,width,message,severity} of report.result.findings) {
    if (severity!=='error' && !rule.startsWith('axe.')) continue
    const key=JSON.stringify([rule,id,message])
    if (!grouped.has(key)) grouped.set(key,{rule,ids:[id],widths:[],check:message,
      question:rule==='keyboard.focus-lost'?'Which control should receive focus when the current control disappears?':
        'Does this also happen in the application, or is the fixture responsible?'})
    const item=grouped.get(key)!
    if (!item.widths.includes(width)) item.widths.push(width)
  }
  attention.push(...grouped.values())
  const images=new Map(report.result.cases.map(c=>[c.id+':'+c.width,c.viewportDigest]))
  for (const row of matrix.rows) {
    if (nonempty(row.exclude)) continue
    const same=new Map<string,string[]>()
    for (const state of row.states) {
      if (!state.id || nonempty(state.omit)) continue
      const views=widths.map(w=>images.get(state.id+':'+w))
      if (views.some(d=>!d)) continue
      const key=views.join(':')
      if (!same.has(key)) same.set(key,[])
      same.get(key)!.push(state.id)
    }
    for (const ids of same.values()) if (ids.length>1) attention.push({rule:'same-render',ids,widths,
      check:'The final viewports match at every checked width. Compare args, transitions and play assertions.',
      question:'What observable difference should these stories demonstrate?'})
  }
  return attention
}

export async function setupGallery(root:string,opts:StorybookOptions,sources:Sources,graph:Graph,project:Project,plan:Target[],checkRevision:()=>void) {
  const db=new Records(root)
  const path=opts.input??defaultPath
  if (!/^\.design-loop\/storybook\/[\w.-]+\.json$/.test(path)) throw Error('Use a local .design-loop/storybook/*.json matrix.')
  const production=[...sources.files.keys()].filter(f=>!illustrativeFile(f)).sort()
  const scope=hash(JSON.stringify([production.map(file=>[file,fileDigest(sources.files,file)]),plan.map(p=>p.target).sort()]))
  const signals=storySignals(root,sources,graph)
  const questions=decisionPoints(plan,signals,project)
  const template=draft(scope,plan,questions)
  const resumed=db.has(path)
  const matrix:unknown=resumed?db.json(path):template
  validate(matrix)
  if (opts.input && !resumed) throw Error('Missing setup matrix. Start with --setup alone.')
  if (opts.write) {
    checkRevision()
    if (resumed) throw Error('Preserve the existing Storybook setup matrix. Resume with --setup.')
    folder(root,'.design-loop/storybook')
    await save(root,path,JSON.stringify(template,null,2)+'\n',false)
  }

  const {blockers,coverage,mapped,pending}=reconcile(matrix,template,plan,sources,project)
  if (!plan.length) blockers.push('No component inventory. Investigate unsupported sources manually.')
  if (!sources.coverage.enumerationComplete || sources.coverage.skippedFiles || production.some(f=>/\.(vue|svelte)$/i.test(f)) ||
      graph.findings.some(f=>f.rule.startsWith('unsupported-') && !illustrativeFile(f.file)))
    blockers.push('Source coverage incomplete. Recheck unsupported or skipped inputs manually.')
  const config=project.storybook.configFiles.filter(f=>/(?:^|\/)\.storybook\/main\.[mc]?[jt]s$/.test(f))
  if (config.length!==1 || !config[0].startsWith('.storybook/')) blockers.push('Select a single owning package with a local .storybook/main.')
  if (!resumed) blockers.push('Save the agreed setup matrix before implementation.')
  const reviewFiles=new Set([...project.storybook.storyFiles,...[...mapped.values()].map(s=>s.file)])
  for (const file of sources.files.keys()) {
    if (/(?:^|\/)(?:stories|__stories__|fixtures?|__fixtures__|mocks?|__mocks__)\/|(?:^|[/.])(?:story|stories)\./i.test(file))
      reviewFiles.add(file)
  }
  // Production inputs are in the scope digest. Include illustrative helpers
  // reachable by file imports even if their names don't follow CSF conventions.
  const imports=new Map<string,string[]>()
  for (const {from,to,kind} of graph.edges) {
    if (!['imports','reexports'].includes(kind) || !sources.files.has(to)) continue
    if (!imports.has(from)) imports.set(from,[])
    imports.get(from)!.push(to)
  }
  const reachable=new Set(reviewFiles)
  for (const file of reachable) for (const to of imports.get(file)??[]) {
    reachable.add(to)
    if (illustrativeFile(to)) reviewFiles.add(to)
  }
  const receipt=review(root,matrix,project,reviewFiles)
  if (!receipt.current) blockers.push('Current independent Storybook and accessibility reviews for the entire matrix are required.')
  const widths=opts.widths??[375,1280]
  if (!widths.some(w=>w<=480) || !widths.some(w=>w>=1024)) blockers.push('Include narrow and wide widths.')
  let verification:BuildCheck|undefined
  let buildRun:Awaited<ReturnType<typeof compile>>|undefined
  if (opts.compile && config.length===1 && config[0].startsWith('.storybook/')) {
    checkRevision()
    buildRun=await compile(root)
    checkRevision()
    if (buildRun.code===0) {
      verification=await verifyBuild(root,{build:buildRun.build,widths,axe:true,storyChecks:true,capture:opts.capture,timeoutMs:policy(root).browser.timeoutMs})
      checkRevision()
      if (!verification.ok) blockers.push('The fresh build has failed or missing plays, browser or accessibility checks.')
      const built=new Map(verification.entries.map(entry=>[entry.id,entry]))
      const perFile=new Map<string,number>()
      for (const {file} of built.values()) perFile.set(file,(perFile.get(file)??0)+1)
      const passed=new Set(verification.result.cases.filter(r=>r.ok && r.play==='passed' && r.axe==='passed').map(r=>r.id+':'+r.width))
      for (const [id,{file,exportName}] of mapped) {
        const entry=built.get(id)
        // An older index without export names can only identify a one-story file.
        if (!entry || entry.file!==file || (entry.exportName===undefined ? perFile.get(file)!==1 : entry.exportName!==exportName) ||
            !widths.every(w=>passed.has(id+':'+w)))
          blockers.push('Missing, mismatched or unverified story at required widths: '+id)
      }
      for (const id of built.keys()) if (!mapped.has(id)) blockers.push('Unaccounted built story: '+id)
      if (resumed && JSON.stringify(db.json(path))!==JSON.stringify(matrix)) blockers.push('Setup matrix changed during verification.')
      if (receipt.current && !review(root,matrix,project,reviewFiles).current) blockers.push('Review changed during verification.')
    } else blockers.push('Fresh build failed. Disregard prior indexes.')
  } else blockers.push('Fresh gallery build, plays and accessibility checks pending.')
  const complete=blockers.length===0
  const counts={targets:plan.length,shared:plan.filter(p=>kind(p)==='shared').length,feature:plan.filter(p=>kind(p)==='feature').length,
    withSource:plan.filter(p=>p.existing.length).length,unlinked:plan.filter(p=>!p.existing.length).length,
    needsManualReview:plan.filter(p=>p.blockers.length).length,mapped:coverage.filter(c=>c.status==='mapped').length,
    excluded:coverage.filter(c=>c.status==='excluded').length,verified:complete?coverage.filter(c=>c.status==='mapped').length:0}
  const batches=groupTargets(plan)
  const attention=verification?reviewSignals(verification,widths,matrix):[]
  const setup={complete,scope,counts,dispatch,attention,questions,openQuestions:pending,patterns:signals,batches,
    matrix,path,resumed,saved:!!opts.write,coverage,reviewFiles:[...reviewFiles].sort(),reviewCases:setupCases(matrix),template:resumed?template:undefined,review:receipt,blockers,
    next:complete?'Report verified scope and all exclusions.':blockers[0]}
  return {state:complete?'setup-complete':'setup-partial',ok:complete || (!opts.requireComplete && !opts.compile),
    setup,buildRun,verification:verification??'not-run'}
}
