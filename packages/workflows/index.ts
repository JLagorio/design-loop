import { coordinate, type ReviewReport } from '../reviews/index.js'
import { ensure, hash, Journal, message, slug } from './journal.js'

type Input = Record<string,unknown>
type Snapshot = {files:string[],digest:string}
type Scenario = {id:string,expected:string,forbidden:string[],evidence:string}
type Plan = {
  kind:'audit'|'fix'|'build'|'storybook', goal:string, author:string, roles:string[], cases:Scenario[],
  files:string[],create:string[],dependsOn:string[],initial:Snapshot,guard?:Snapshot,prerequisites?:Snapshot
}
type Stage = 'planned'|'executing'|'reviewing'|'reviewed'|'verifying'|'recovery'|'escalated'|'complete'
type State = {
  plan:Plan, scope:string, stage:Stage, attempt:number, approval?:Snapshot, work?:Snapshot, evidence?:Snapshot,
  implementation?:Snapshot, verification?:Snapshot, active?:Input, reason?:string
}
type Step = {record:{
  task:string, sequence:number, id:string, action:string, request:string, previous:string, state:State, note?:string
},head:string}
type Summary = {
  ok:boolean, task:string, state:Stage|'blocked'|'stale', next:string,
  head?:string, scope?:string, attempt?:number, events?:number, issue?:string, review?:ReviewReport,
  reviewId?:string, approval?:string, evidence?:Snapshot, work?:Snapshot, receipts?:string[],
  history?:{id:string,action:string,attempt:number,stage:Stage,head:string,reviewId?:string,note?:string}[],
  preview?:boolean, replayed?:boolean, plan?:Plan
}
type Options = {input?:string,write?:boolean,task?:string,event?:Input}
const roles = ['product','engineering','design','accessibility','storybook']
const pending = (s:State)=>s.stage==='reviewing' || s.stage==='verifying'
const clean = (v:string)=>v.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ')
function text(v:unknown): v is string {
  return typeof v==='string' && !!v.trim() && !/[\x00-\x1f\x7f]/.test(v) &&
    !/^(todo|tbd|none|unknown|placeholder|n\/a)$/i.test(v.trim())
}
function list(value:unknown, name:string, empty=false):string[] {
  ensure(Array.isArray(value) && (empty || value.length) && value.every(text) &&
    new Set(value).size===value.length,'Supply distinct '+name)
  return [...value].sort()
}
function productFile(path:string) {
  ensure(!path.split('/').some(p=>!p || /^\.{1,2}$|^\.(?:design-loop|git|env(?:[.].*)?|npmrc|netrc)$|^(credentials(?:\..*)?|id_rsa|.*\.(?:key|p12|pem))$/i.test(p)) &&
    !/[\\:]/.test(path),'Supply project files outside workflow records and private configuration')
}
function pick(raw:Input, allowed:string[]) {
  ensure(Object.keys(raw).every(k=>allowed.includes(k)),'Unexpected field in workflow event')
}
function snapshotReviews(db:Journal, ids:string[], subject:string[], kind:string, task:string) {
  const refs:string[]=[]
  let design=false
  for (const id of ids) {
    ensure(slug(id),'Invalid review prerequisite')
    const receipt=db.gate(id)
    if (receipt.task===task && receipt.kind==='design') design=true
    ensure(!receipt.subject.files.some((p:string)=>subject.includes(p)),'A prerequisite includes mutable work. Freeze separate approved references.')
    refs.push('.design-loop/reviews/'+id+'.json')
    if (['options','design','lesson','transfer'].includes(receipt.kind)) refs.push('.design-loop/decisions/'+id+'.json')
  }
  if (kind==='build') ensure(design,'A build needs a current owner-approved design receipt for this task')
  return refs.length ? db.snapshot(refs) as Snapshot : undefined
}
function first(db:Journal, input:Input, task:string):State {
  pick(input,['version','task','id','action','kind','author','goal','roles','files','create','protect','dependsOn','cases'])
  const {kind,author,goal,cases}=input
  ensure(kind==='audit'||kind==='fix'||kind==='build'||kind==='storybook','Choose audit, fix, build or storybook')
  ensure(text(author)&&text(goal),'Supply an author and a concrete task goal')
  const required=list(input.roles,'review roles')
  ensure(required.length>=2 && required.every(r=>roles.includes(r)),'Assign at least two distinct independent roles')
  if (kind==='storybook') ensure(required.includes('storybook'),'Include an independent Storybook reviewer')
  const files=list(input.files,'existing work files')
  const create=list(input.create??[],'planned new files',true)
  const protect=list(input.protect??[],'protected references',true)
  const paths=[...files,...create,...protect]
  paths.forEach(productFile)
  ensure(new Set(paths.map(clean)).size===paths.length,'Keep work, new files and protected references separate')
  ensure(kind!=='audit'||!create.length,'An audit cannot declare new files')
  ensure(create.every(file=>!db.has(file)),'Planned new file already exists')
  const dependsOn=list(input.dependsOn??[],'review IDs',true)
  const prerequisites=snapshotReviews(db,dependsOn,kind==='audit'?[]:files,kind,task)
  ensure(Array.isArray(cases) && cases.length,'Supply all acceptance cases')
  const scenarios=cases.map((item):Scenario=>{
    ensure(item&&typeof item==='object','Supply valid acceptance cases')
    pick(item,['id','expected','forbidden','evidence'])
    const {id,expected,evidence}=item
    ensure(text(id)&&!id.includes('#')&&text(expected)&&text(evidence),'Every case needs an ID, outcome and required evidence')
    return {id,expected,forbidden:list(item.forbidden,'forbidden effects per case'),evidence}
  })
  ensure(new Set(scenarios.map(s=>clean(s.id))).size===scenarios.length,'Duplicate acceptance case')
  const plan:Plan={kind,author,goal,roles:required,files,create,cases:scenarios,dependsOn,
    initial:db.snapshot(files),guard:protect.length?db.snapshot(protect):undefined,prerequisites}
  return {plan,scope:hash({task,plan}),stage:'planned',attempt:0}
}
function prerequisites(db:Journal,task:string,s:State) {
  ensure(hash({task,plan:s.plan})===s.scope,'Frozen plan changed')
  const {plan}=s
  if (plan.guard) db.match(plan.guard,'Protected files')
  if (plan.prerequisites) {
    db.match(plan.prerequisites,'Prior reviews or decisions')
    snapshotReviews(db,plan.dependsOn,plan.kind==='audit'?[]:plan.files,plan.kind,task)
  }
  if (s.stage==='planned'||plan.kind==='audit') {
    db.match(plan.initial,'Initial subject')
    ensure(plan.create.every(file=>!db.has(file)),'Planned new file appeared before approval')
  }
  if (s.stage!=='planned'&&plan.kind!=='audit') {
    ensure(s.approval,'Missing owner approval')
    db.match(s.approval,'Owner approval')
  }
}
function checkWork(db:Journal,s:State) {
  if(s.work) db.match(s.work,'Submitted work')
  if(s.evidence) db.match(s.evidence,'Execution evidence')
  for (const receipt of [s.implementation,s.verification]) if(receipt) {
    db.match(receipt,'Independent receipt')
    db.gate(receipt.files[0].split('/').pop()!.slice(0,-5))
  }
  if(s.stage==='complete') ensure(s.implementation&&(s.plan.kind==='audit'||s.verification),'Missing independent verification')
}
function dispatch(task:string,s:State,raw:unknown,verify:boolean,prior:Step[]) {
  const {plan}=s
  const unavailable=new Set([clean(plan.author)])
  if (verify) for (const row of prior) {
    const active=row.record.state.active
    if(active?.kind!==plan.kind) continue
    for(const person of Object.values(active.reviewers as Record<string,string>)) unavailable.add(clean(person))
  }
  ensure(raw && typeof raw==='object' && !Array.isArray(raw),'Specify independent reviewers')
  const reviewers=raw as Input
  pick(reviewers,plan.roles)
  const roster:Record<string,string>={}
  for(const role of plan.roles) {
    const name=reviewers[role]
    ensure(text(name)&&!unavailable.has(clean(name)),'Assign a distinct fresh reviewer for '+role)
    roster[role]=name
    unavailable.add(clean(name))
  }
  const id='wf-'+task+'-'+(verify?'verify':'work')+'-'+s.attempt
  ensure(!prior.some(row=>row.record.state.active?.id===id),'Review ID already used')
  const dependsOn=verify ? ['wf-'+task+'-work-'+s.attempt] : plan.dependsOn
  // A success observation cannot silently stand in for a negative test.
  // Each forbidden effect is a distinct required check in every role packet.
  const cases=plan.cases.map(c=>({id:c.id,expected:c.expected+'\nRequired evidence\n'+c.evidence}))
  for(const item of plan.cases) item.forbidden.forEach((effect,i)=>{
    cases.push({id:item.id+'#forbidden-'+(i+1),expected:'Disprove this forbidden effect: '+effect+'\nRequired evidence\n'+item.evidence})
  })
  return {version:1,id,task,kind:verify?'verify':plan.kind,author:plan.author,goal:plan.goal,
    files:[...plan.files,...plan.create,...(plan.guard?.files??[])],roles:plan.roles,reviewers:roster,cases,attempt:s.attempt,dependsOn}
}
function summary(db:Journal,task:string,steps:Step[],details=true):Summary {
  const step=steps.at(-1)
  ensure(step,'Unknown workflow task')
  const s=step.record.state
  const next:Record<Stage,string>={
    planned:s.plan.kind==='audit'?'Start the audit on unchanged sources.':'Record explicit owner approval for this scope, then start.',
    executing:s.plan.kind==='audit'?'Inspect the original sources and submit evidence.':'Perform the approved work. Submit the exact work digest and separate execution evidence.',
    reviewing:'Delegate the saved role packets independently, then collect.',
    reviewed:'Assign fresh independent verifiers and replay all cases.',
    verifying:'Reproduce the frozen cases and forbidden effects, then collect.',
    recovery:'Keep failed evidence. Record the cause and recover before a new submission.',
    escalated:'Stop automatic retries. Escalate the unresolved failure to the owner.',
    complete:'Independent checks are current for the recorded scope.'
  }
  const result:Summary={task,head:step.head,state:s.stage,scope:s.scope,attempt:s.attempt,
    next:next[s.stage],events:steps.length,ok:!['recovery','escalated'].includes(s.stage),issue:s.reason,
    reviewId:s.active?.id as string|undefined, receipts:[s.implementation,s.verification].flatMap(r=>r?.files??[])}
  if(details) Object.assign(result,{plan:s.plan,work:s.work,evidence:s.evidence,approval:s.approval?.files[0],
    history:steps.map(({record:r,head})=>({id:r.id,action:r.action,attempt:r.state.attempt,stage:r.state.stage,
      head,reviewId:r.state.active?.id,note:r.note}))})
  try {
    prerequisites(db,task,s)
    checkWork(db,s)
  } catch(error) {
    return {...result,ok:false,state:'stale',issue:message(error),next:'Restore exact evidence. For changed work during review, recover before resubmission. Replan changed scope under a new task.'}
  }
  if(pending(s)) {
    const review=coordinate(db.root,{plan:s.active})
    if(details) result.review=review
    if(review.state==='pending' && review.packets.some(p=>!db.has(p.packetPath))) {
      result.ok=false
      result.next='A packet was not committed. Replay the exact submission or collect to restore missing packets.'
    } else if(review.state==='blocked') {
      result.ok=false
      result.issue=review.issues.join(' ')
      result.next='Resolve blocked checks. Recover if a new review round is needed.'
    } else if(review.state!=='pending') result.next='Collect the independent results.'
  }
  return result
}

const common=['version','task','id','action','from']
function approval(db:Journal,path:unknown,task:string,s:State) {
  ensure(text(path) && path.startsWith('.design-loop/approvals/'),'Supply a separately recorded owner decision under .design-loop/approvals/')
  const owner=db.json(path)
  ensure(owner.task===task && owner.action==='approve' && owner.scope===s.scope &&
    text(owner.by) && clean(owner.by)!==clean(s.plan.author) && text(owner.reason) &&
    text(owner.at) && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(owner.at) &&
    Number.isFinite(Date.parse(owner.at)), 'Missing, stale or self-issued owner approval')
  return db.snapshot([path]) as Snapshot
}
function materialize(db:Journal,s:State,write:boolean) {
  ensure(s.active,'Missing review assignment')
  return coordinate(db.root,{plan:s.active,write})
}
function processEvent(db:Journal,input:Input,write:boolean):Summary {
  const {task,id,action}=input
  ensure(input.version===1&&slug(task)&&slug(id)&&text(action),'Use version 1 with a task, unique event ID and action')
  const steps:Step[]=db.entries(task)
  const previous=steps.at(-1)
  // Keep event replay separate from advancing a task. Replaying an older
  // command returns the current handoff and never rolls back newer work.
  const request=hash(JSON.stringify(input,(_key,value)=>
    value && typeof value==='object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])) : value))
  const existing=steps.find(e=>e.record.id===id)
  if(existing) {
    ensure(existing.record.request===request,'Event ID already bound to another request')
    const current=summary(db,task,steps)
    if (write&&existing===previous&&pending(existing.record.state)&&current.state!=='stale') {
      materialize(db,existing.record.state,true)
      return {...summary(db,task,steps),replayed:true}
    }
    return {...current,replayed:true}
  }
  let state:State, review:ReviewReport|undefined, note:string|undefined
  if(!previous) {
    ensure(action==='plan','Start by freezing a workflow plan')
    state=first(db,input,task)
  } else {
    ensure(input.from===previous.head,'Stale event. Read the latest task head before continuing.')
    const s=previous.record.state
    const plan=s.plan
    prerequisites(db,task,s)
    if(action!=='recover') checkWork(db,s)
    if(action==='start') {
      pick(input,plan.kind==='audit'?common:[...common,'approval'])
      ensure(s.stage==='planned','Start requires a frozen plan')
      state={...s,stage:'executing',approval:plan.kind==='audit'?undefined:approval(db,input.approval,task,s)}
    } else if(action==='submit'||action==='verify') {
      const verify=action==='verify'
      pick(input,verify?[...common,'reviewers']:[...common,'reviewers','subjectDigest','evidence'])
      ensure(verify?s.stage==='reviewed':s.stage==='executing',verify?'Verification requires a current implementation receipt':'Submit only during execution')
      const active=dispatch(task,s,input.reviewers,verify,steps)
      ensure(!db.has('.design-loop/dispatch/'+active.id)&&!db.has('.design-loop/reviews/'+active.id+'.json'),
        'Review ID occupied outside this workflow. Preserve prior records.')
      state={...s,active,stage:verify?'verifying':'reviewing'}
      if(!verify) {
        const work=db.snapshot([...plan.files,...plan.create])
        ensure(work.digest===input.subjectDigest,'Submitted digest does not match current work')
        const artifacts=list(input.evidence,'execution evidence')
        ensure(artifacts.every(p=>p.startsWith('.design-loop/features/'+task+'/artifacts/')),
          'Record execution evidence under .design-loop/features/<task>/artifacts/')
        state={...state,work,evidence:db.snapshot(artifacts)}
      }
      review=materialize(db,state,false)
      ensure(review.state==='pending',review.issues.join(' ')||'A fresh review assignment is required')
    } else if(action==='collect') {
      pick(input,common)
      ensure(pending(s),'Collect requires a current assignment')
      const dispatchPath='.design-loop/dispatch/'+s.active?.id
      if(!db.has(dispatchPath+'/manifest.json') || plan.roles.some(role=>!db.has(dispatchPath+'/'+role+'/packet.json'))) {
        ensure(write,'Missing review packets. Replay submission with --write.')
        const repair=materialize(db,s,true)
        ensure(repair.state==='pending','Retry the exact submission before collecting reviewer results.')
        return {...summary(db,task,steps),ok:false,review:repair,next:'Packets restored. Have each role independently recheck the exact revision.'}
      }
      review=materialize(db,s,write)
      if(review.state==='pending'||review.state==='blocked') return {...summary(db,task,steps),review,ok:false}
      if(review.state==='verified') {
        const implementation=s.stage==='reviewing'
        const stage=implementation&&plan.kind!=='audit'?'reviewed':'complete'
        if(!write) return {...summary(db,task,steps),review,preview:true,next:'Commit the validated '+stage+' transition with --write.'}
        const receipt='.design-loop/reviews/'+review.id+'.json'
        const evidence=db.snapshot([receipt])
        db.gate(review.id)
        state={...s,stage,active:undefined,...(implementation?{implementation:evidence}:{verification:evidence})}
      } else {
        state={...s,stage:review.state==='escalated'||s.attempt>=2?'escalated':'recovery',
          reason:review.issues.join(' ')||'Independent check failed'}
      }
    } else if(action==='recover') {
      pick(input,[...common,'reason'])
      ensure(pending(s)||s.stage==='recovery'||s.stage==='reviewed','No active review to recover')
      ensure(text(input.reason),'Record the cause before retrying')
      note=input.reason
      // Previously submitted evidence is never overwritten. Preserve stale,
      // failed and blocked assignments in their original directories.
      state=s.attempt>=2?{...s,stage:'escalated',reason:note}:
        {stage:'executing',scope:s.scope,plan,approval:s.approval,attempt:s.attempt+1}
    } else throw Error('Unsupported workflow action')
  }
  const record={task,sequence:steps.length,previous:previous?.head??'',id,action,request,state,note}
  const entry={record,head:hash(record)}
  if(!write) {
    const preview=summary(db,task,[...steps,entry])
    // No packets should exist before an approved submission has committed.
    if(pending(state)) return {...preview,ok:true,next:'Commit this assignment before delegating.',review,preview:true}
    return {...preview,review,preview:true}
  }
  prerequisites(db,task,state)
  if(!['recovery','escalated'].includes(state.stage)) checkWork(db,state)
  db.append(task,steps.length,entry)
  if(pending(state)) review=materialize(db,state,true)
  const current=summary(db,task,[...steps,entry])
  return {...current,review:review??current.review}
}

function status(db:Journal,task:string,details=true):Summary {
  try { return summary(db,task,db.entries(task),details) }
  catch(error) {return {task,state:'blocked',ok:false,issue:message(error),next:'Restore the recorded workflow before continuing.'}}
}

export function workflow(root:string,options:Options={}):Summary & {tasks?:Summary[]} | {
  ok:boolean, state:'board', tasks:Summary[]
} {
  try {
    const db=new Journal(root)
    const {input,task,event,write=false}=options
    ensure([input,task,event].filter(v=>v!==undefined).length<=1,'Select an event file or task')
    if(input!==undefined||event!==undefined) return processEvent(db,event??db.json(input!),write===true)
    ensure(!write,'Supply an event file before writing')
    if(task!==undefined) return status(db,task)
    const tasks=db.tasks().map(id=>status(db,id,false))
    return {ok:tasks.every(t=>t.ok),state:'board',tasks}
  } catch(error) {
    return {task:options.task??'',ok:false,state:'blocked',issue:message(error),next:'Read the current workflow state and resolve this issue.'}
  }
}
