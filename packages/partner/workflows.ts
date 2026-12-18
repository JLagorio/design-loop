import {createHash} from 'node:crypto'
import {strategyFor} from './strategy.js'
import type {WorkflowTrace} from '../init/traces.js'
import type {Baseline} from '../init/types.js'
import type {Entry, Opportunity, Site, Trait} from './types.js'

type Binding = WorkflowTrace['events'][number]
type Lead = Omit<Opportunity,'options'>

export function words(value:string):string {
  const parts=value.replace(/(\p{Ll}|\d)(\p{Lu})/gu,'$1 $2').replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu,'$1 $2')
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  return parts.map((p,i)=>/^[A-Z]{2,}$/.test(p) ? p : i ? p.toLowerCase() : p[0].toUpperCase()+p.slice(1)).join(' ')
}

function fileLabel(file:string) {
  const parts=file.split('/')
  const stem=parts.pop()!.replace(/\.[^.]+$/,'')
  return words(/^(index|page|layout|route)$/i.test(stem) && parts.length ? parts.at(-1)! : stem) || 'Screen'
}

export function screenLabel(trace:WorkflowTrace):string {
  const name=trace.screens[0]
  return name && !/^(index|page|default|layout|route)$/i.test(name) ? words(name) || fileLabel(trace.file) : fileLabel(trace.file)
}

export function eventLabel(event:Binding):string {
  return words((event.handler || event.inlineCall || event.name).replace(/^(on|handle)(?=[A-Z])/,''))
}

export function localEvents(trace:WorkflowTrace):Binding[] {
  return trace.events.filter(e=>e.file===trace.file)
}

function group<T>(items:T[],key:(item:T)=>string) {
  const groups=new Map<string,T[]>()
  for (const item of items) {
    const k=key(item)
    if (!groups.has(k)) groups.set(k,[])
    groups.get(k)!.push(item)
  }
  return groups
}

const compare=(a:string,b:string)=>a<b?-1:a>b?1:0
const bySite=(a:Site,b:Site)=>compare(a.file,b.file)||a.line-b.line
const distinct=<T>(items:T[],key:(item:T)=>string)=>[...group(items,key).values()].map(row=>row[0])
const site=(s:Site)=>s.file+'\0'+s.line
const list=(items:string[])=>new Intl.ListFormat('en').format(items)

// Priorities are review heuristics. A repeated source path does not measure usage.
const priority={
  safety:[62,'potential loss'],
  slip:[75,'possible confusion with a destructive action'],
  boundary:[64,'different possible effects'],
  transfer:[59,'a shared action'],
  name:[45,'an unverified removal signal'],
  scope:[60,'ambiguous scope'],
  navigation:[59,'wayfinding'],
  recovery:[55,'interrupted work'],
  access:[57,'possible access barrier'],
  parity:[43,'an existing keyboard path to verify'],
  return:[51,'resuming a task'],
  load:[53,'competing decisions']
} as const
type Candidate=Omit<Lead,'id'|'score'> & {focus:keyof typeof priority,anchor:string,origins?:number}
type Add=(item:Candidate)=>void

const vocabulary:Record<Trait,RegExp>={
  accessibility:/\b(keyboard|blind|wcag|accessibility|accessible|screen readers?|assistive|motor|low vision)\b/i,
  confirmation:/\b(confirm\w*|accidental\w*|mistakes?|destructive|irreversible|safety|wrong target)\b/i,
  speed:/\b(speed|fast\w*|quick\w*|throughput|efficien\w*|latency|frequent\w*|experts?|time to)\b/i,
  clarity:/\b(clarity|clear\w*|confus\w*|novices?|beginners?|first time|learn\w*|discover\w*|simpl\w*)\b/i,
  context:/\b(context|navigation|navigate|wayfinding|backtrack\w*|orientation|resume|find\w*|switch\w*)\b/i,
  recovery:/\b(recover\w*|retry|retries|undo|interrupt\w*|offline|fail\w*|lost|loss|drafts?)\b/i
}
function relevantWords(text:string) {
  return words(text).toLowerCase().split(' ').filter(t=>t.length>=3 &&
    !/^(the|from|with|for|and|use|page|screen|view|edit|choose|app|panel|dialog|click|change|button|form)$/.test(t))
    .map(t=>t.replace(/([^s])s$/,'$1'))
}

function ranker(entries:Entry[]) {
  const answers=Object.entries(strategyFor(entries)).flatMap(([name,assessment])=>
    assessment.status==='recorded' && assessment.value ?
      [{name,text:assessment.value,terms:new Set(relevantWords(assessment.value))}] : [])
  return ({focus,anchor,origins=1,reason,evidence,...item}:Candidate):Lead=>{
    const [base,why]=priority[focus]
    const reach=Math.min(9,3*(origins-1))
    const terms=relevantWords(item.workflow)
    const matches:string[]=[]
    let bonus=0
    for (const answer of answers) {
      const shared=[...new Set(terms.filter(t=>answer.terms.has(t)))]
      const trait=item.traits.find(t=>vocabulary[t].test(answer.text))
      if (!shared.length && !trait) continue
      // Matching both action and object is more specific than sharing one
      // noun. Keep this a vocabulary cue, not an inferred owner preference.
      const topic=shared.length>1 ? 22 : !shared.length ? 0 : shared[0]===terms[0] ? 14 : 7
      const need=trait===item.traits[0] ? 15 : trait ? 5 : 0
      matches.push(answer.name+' ('+(topic>=need?shared.slice(0,2).join(' '):trait)+')')
      bonus+=Math.max(topic,need)
    }
    bonus=Math.min(25,bonus)
    const id='opp-'+createHash('sha256').update(JSON.stringify([focus,anchor])).digest('hex').slice(0,16)
    return {...item,id,score:base+reach+bonus,
      reason:reason+' Priority starts at '+base+' for '+why+
        (reach?' + '+reach+' for '+origins+' source modules':'')+
        (bonus?' + '+bonus+' for terms matching the recorded '+list(matches):'')+'.',
      evidence:distinct(evidence,site).slice(0,12).map(({file,line})=>({file,line}))}
  }
}

type Effect=WorkflowTrace['writes'][number] | WorkflowTrace['nativeCalls'][number]
const effectName=(e:Effect)=>'command' in e ? e.command : e.kind
const bindingKey=(e:Binding)=>[site(e),e.name,e.handler,e.inlineCall].join('\0')
// Compare the actual operation sites. HTTP verbs, event prop names and shared
// components alone cannot establish that two users are doing the same thing.
const operation=(e:Effect)=>'command' in e ?
  ['native',e.targets?.length===1 ? e.targets[0].file : e.file,e.command].join('\0') :
  ['write',site(e),e.kind].join('\0')
const changing=(e:Effect)=>'kind' in e || /\b(save|set|write|create|update|commit|rename|move|import|export|submit|publish|send|upload|push|pull)\b/i.test(words(e.command))
const removal=(name:string)=>/\b(delete|discard|purge|destroy|erase|remove|clear storage)\b/i.test(words(name))
const destructive=(e:Effect)=>removal(effectName(e)) || ('kind' in e && e.kind.endsWith('.clear'))
const effectLabel=(e:Effect)=>{
  if ('command' in e) {
    const name=words(e.command)
    return words(name.match(/\b(delete|discard|purge|destroy|erase|remove) .+/i)?.[0] ?? name)
  }
  const action=eventLabel(e.event)
  if (action && !/^(click|change|key down|blur|action|fetch|form action|select)$/i.test(action)) return action
  return destructive(e) ? 'Remove data' : 'Save changes'
}

const implicit=(e:Effect)=>/^(onChange|onBlur|onInput)$/.test(e.event.name)
const statusCue=(name:string)=>/\b(failed|saving|conflict|unsaved|pending|save state|dirty|error|submitting)\b/i.test(words(name))

function sharedActions(effects:Effect[],label:(file:string)=>string,state:Map<string,WorkflowTrace['state']>,add:Add) {
  const covered=new Set<string>()
  const changes=effects.filter(e=>changing(e)||destructive(e))
  const byTrigger=group(changes,e=>bindingKey(e.event))
  const bySource=group(changes,e=>e.event.file)
  for (const related of group(changes,operation).values()) {
    const sources=distinct(related,e=>e.event.file)
    if (sources.length<2) continue
    const first=sources[0]
    if (covered.has(operation(first))) continue
    const workflow=effectLabel(first)
    const target='command' in first ? 'command '+first.command : first.kind+' write site'
    const anchor='command' in first ? operation(first) :
      JSON.stringify([first.file,first.kind,sources.map(e=>[e.event.file,eventLabel(e.event)])])
    const local=(e:Effect)=>byTrigger.get(bindingKey(e.event))!
    // A second operation with a matching subject on only some paths is a
    // stronger reason to compare intent than a count of calls to a helper.
    const subjects=relevantWords(workflow).slice(1)
    const companionOf=(e:Effect)=>local(e).find(other=>operation(other)!==operation(e) &&
      relevantWords(effectLabel(other)).slice(1).some(w=>subjects.includes(w)))
    const overlap=sources.find(companionOf)
    const companion=overlap && companionOf(overlap)
    const single=companion && sources.find(e=>local(e).length===1 &&
      bySource.get(e.event.file)!.some(other=>operation(other)===operation(companion)))
    const auto=sources.find(implicit)
    const deliberate=sources.find(e=>!implicit(e))
    const feedback=auto && deliberate && /^(save|commit|submit|persist|write)\b/i.test(workflow) &&
      state.get(auto.event.file)?.some(s=>statusCue(s.name))
    if (overlap && single && companion && !feedback) {
      const also=effectLabel(companion)
      const a=label(overlap.event.file), b=label(single.event.file)
      add({focus:'boundary',anchor,workflow,related:also,origins:sources.length,
        title:'Clarify when “'+workflow+'” also involves “'+also+'”',
        hypothesis:'Someone moving between '+a+' and '+b+' may expect “'+workflow+'” to have the same scope in both places. Previewing what changes and what stays the same could prevent unintended edits or needless corrections.',
        metric:'Before acting in each location, ask whether “'+also+'” will also happen. Increase correct predictions over the current flow without more unintended changes or fewer completed tasks. Count abandonments.',
        reason:'In '+a+', '+overlap.event.name+' links to both '+effectName(overlap)+' and '+effectName(companion)+'. In '+b+', the separate '+single.event.name+' path reaches only '+effectName(single)+'. Check for unrelated tasks, conditional effects and existing explanations. Interrupt between effects and verify retry preserves completed work.',
        traits:['clarity','confirmation','context'],evidence:[overlap.event,single.event,overlap,companion]})
      covered.add(operation(first))
      covered.add(operation(companion))
      continue
    }

    // A common native helper can be incidental to unrelated user tasks.
    // Only compare it across different implicit and deliberate triggers.
    if ('command' in first && (!auto || !deliberate)) continue
    const names=sources.slice(0,4).map(e=>label(e.event.file)+' ('+e.event.name+')')
    const statuses=sources.flatMap(e=>(state.get(e.event.file)??[]).filter(s=>statusCue(s.name)).slice(0,1)).slice(0,3)
    const cues=statuses.length ? ' Compare feedback around '+list(statuses.map(s=>s.name+' in '+label(s.file)))+'.' : ''
    const more=deliberate && local(deliberate).filter(e=>operation(e)!==operation(first)).slice(0,2)
    if (feedback && deliberate && more?.length) {
      const destination=label(deliberate.event.file)
      add({focus:'transfer',anchor,workflow,related:effectLabel(more[0]),origins:sources.length,
        title:'Recover from a partial “'+workflow+'” in '+destination,
        hypothesis:'People switching from '+label(auto.event.file)+' to '+destination+' may misread a partial failure as a failed save. Identifying which changes took effect could help them retry only the unfinished work.',
        metric:'In a test fixture, interrupt the operation after one change. Increase the share of attempts recovered without duplicate changes over the current flow, with no loss of edits.',
        reason:'Bindings in '+list(names)+' trace to the same '+target+'. In '+destination+' the same binding also reaches '+list(more.map(effectName))+
          '. Verify which branches can run together and whether partial completion is possible.'+cues,
        traits:['recovery','context','clarity'],evidence:[...sources.slice(0,4).map(e=>e.event),first,...more,...statuses]})
      covered.add(operation(first))
      continue
    }
    const timing=auto && deliberate ? 'Moving from '+label(auto.event.file)+' to '+label(deliberate.event.file)+
      ' may make it hard to tell whether another step is needed.' : 'People may repeat a completed action when switching entry points.'
    add({focus:'transfer',anchor,workflow,origins:sources.length,
      title:'Show when “'+workflow+'” takes effect across entry points',
      hypothesis:timing+' Distinct pending, completed and failed states could reduce duplicate attempts.',
      metric:'Compare repeated attempts per task after switching entry points with the current flow. Require a decrease without more unfinished tasks.',
      reason:'Bindings in '+list(names)+' trace to the same '+target+'.'+cues+' Check the active branch and actual effects.',
      traits:destructive(first)?['confirmation','recovery','context']:['context','recovery','clarity'],
      evidence:[...sources.slice(0,4).map(e=>e.event),...sources.slice(0,4),...statuses]})
    covered.add(operation(first))
  }
  return covered
}

type Surface={
  file:string,label:string,events:Binding[],state:WorkflowTrace['state'],effects:Effect[],
  trace?:WorkflowTrace,consumers:WorkflowTrace[],findings:Baseline['findings']
}
const binding=(e:Binding)=>e.handler || e.inlineCall || e.name
const cue=(name:string)=>/\b(confirm|confirming|undo|restore|revert|retry|recover)\b/i.test(words(name))

function consequences({file,label,events,state,effects}:Surface,covered:Set<string>,add:Add) {
  const loss=effects.find(e=>destructive(e) && !covered.has(operation(e)))
  const guard=state.find(s=>cue(s.name)) ?? events.find(e=>cue(binding(e)))
  const named=events.find(e=>/^(delete|purge|destroy|erase) .+/i.test(eventLabel(e)) &&
    !effects.some(x=>bindingKey(x.event)===bindingKey(e)))
  if (loss || (named && guard)) {
    const source=loss?.event ?? named!
    const action=loss ? effectLabel(loss) : eventLabel(source)
    const target=loss && 'command' in loss && loss.targets?.length===1 ? loss.targets[0] : undefined
    const signal=loss ? source.name+' traces to '+effectName(loss) : 'A binding names '+binding(source)
    // Source adjacency is a reason to inspect the rendered order. It cannot
    // establish proximity on screen, missing safeguards or irreversibility.
    const sibling=loss && !guard && ('kind' in loss || target) && events.find(e=>e.name===source.name &&
      e.line!==source.line && Math.abs(e.line-source.line)<=12 && /^(open|select|view|edit|preview)\b/i.test(eventLabel(e)))
    const competing=sibling ? ' Check whether “'+eventLabel(sibling)+'” and “'+action+'” appear together and look distinct.' : ''
    const protection=guard ? ' Check whether '+binding(guard)+' protects this action and what can be restored.' :
      ' No local confirmation or recovery cue surfaced in the trace. Check actual safeguards and reversibility.'
    add({focus:sibling?'slip':loss?'safety':'name',anchor:file,workflow:action+' in '+label,
      title:sibling ? 'Distinguish “'+action+'” from “'+eventLabel(sibling)+'”' : 'Check the scope of “'+action+'” in '+label,
      hypothesis:sibling ? 'Someone aiming for “'+eventLabel(sibling)+'” could activate the destructive action by mistake. Separating the controls and previewing the target could prevent loss.' :
        'When two targets look alike, people may choose the wrong one. Naming the target and affected scope at the decision point could prevent unintended loss.',
      metric:sibling ? 'Compare unintended changes per 100 “'+eventLabel(sibling)+'” attempts in a test fixture. Require a decrease without fewer successful intentional actions.' :
        'Compare wrong-target completions per 100 attempts with the current flow. Require fewer errors without a drop in completion of intended actions.',
      reason:signal+'.'+competing+protection,
      traits:['confirmation','recovery','context'],
      evidence:[source,...(loss?[loss]:[]),...(target?[target]:[]),...(guard?[guard]:[]),...(sibling?[sibling]:[])]})
  }

  const changes=effects.filter(changing)
  // Several possible effects on a single binding may be mutually exclusive.
  // Surface this as a scope question, never as an observed sequence of writes.
  const branches=[...group(changes,e=>bindingKey(e.event)).values()].map(g=>distinct(g,operation))
    .filter(g=>g.length>1 && g.some(e=>!covered.has(operation(e))) &&
      g.some(e=>'kind' in e || !/^(onKeyDown|onClick|onKeyUp)$/.test(e.event.name))).sort((a,b)=>b.length-a.length)
  if (branches.length) {
    const alternatives=branches[0].slice(0,3)
    const names=alternatives.map(effectName)
    const source=alternatives[0].event
    const other=branches.find(b=>binding(b[0].event)!==binding(source) && alternatives.every(e=>b.some(x=>operation(e)===operation(x))))?.[0].event
    add({focus:'scope',anchor:file,workflow:'Choose what to change in '+label,related:effectLabel(alternatives[1]),
      title:'Clarify the scope of “'+eventLabel(source)+'” in '+label,
      hypothesis:'People may expect a change to apply to just the item in front of them. A preview naming the affected objects could reduce surprises after leaving '+label+'.',
      metric:'Ask people to predict which objects will change before acting. Require a higher share of correct predictions than in the current flow with no increase in unintended changes.',
      reason:'The '+binding(source)+' binding can reach '+list(names)+'. '+(other ? binding(other)+' has the same links. ' : '')+
        'Check whether these paths are alternatives and which consequences are visible before acting.',
      traits:['clarity','confirmation','context'],evidence:[source,...alternatives,...(other?[other]:[])]})
    return
  }

  const edit=state.find(s=>/\b(draft|dirty|unsaved)\b/i.test(words(s.name)))
  const status=state.find(s=>statusCue(s.name))
  const save=events.find(e=>/^(save|submit|persist|commit)\b/i.test(eventLabel(e)))
  const exit=events.find(e=>/^(close|cancel|dismiss|navigate|back)\b/i.test(eventLabel(e)))
  const localEdit=edit && status && !changes.some(x=>covered.has(operation(x)))
  const effect=changes.find(e=>!covered.has(operation(e)) && !destructive(e) &&
    ('kind' in e || implicit(e) || localEdit))
  if (!effect && (changes.length || !edit || !(save ? status : exit))) return
  const source=effect?.event ?? save ?? exit!
  const action=effect ? effectLabel(effect) : save ? eventLabel(save) : 'Edit'
  const automatic=effect && implicit(effect)
  const signal=effect ? source.name+' traces to '+effectName(effect) : binding(source)+' appears alongside '+edit!.name
  add({focus:'recovery',anchor:file,workflow:action+' in '+label,
    title:automatic ? 'Show when changes take effect in '+label : 'Resume interrupted work in '+label,
    hypothesis:(automatic?'Leaving a field can make the commit point hard to judge. ':'After an interruption, people may have to reconstruct their last edit. ')+
      'Retaining the proposed change and showing its status before retry could reduce re-entry and duplicate actions.',
    metric:'Interrupt the task before completion. Increase the share resumed without re-entry over the current flow, with no increase in duplicate changes.',
    reason:signal+'. Verify which changes survive leaving and how a failed attempt is distinguished from a completed one.',
    traits:['recovery','context','clarity'],evidence:[source,...(effect?[effect]:[]),...(edit?[edit]:[]),...(status?[status]:[])]})
}

function wayfinding({file,label,trace,events,state}:Surface,add:Add) {
  if (!trace) return
  const routes=distinct(trace.routes,p=>p)
  const screens=distinct(trace.components.filter(c=>c.relation==='direct' && /(?:Page|Screen)$/.test(c.name)),c=>c.file)
  const navigation=events.filter(e=>/^(navigate|go to|switch tab|open (path|tab|page|file|folder|doc|view))\b/i.test(eventLabel(e)))
  const controls=trace.components.filter(c=>c.relation==='direct' && /(Nav|Sidebar|QuickOpen|Breadcrumb|Search|Menu)/.test(c.name))
  if (routes.length>1 || screens.length>=4 || navigation.length>=4 && /nav|sidebar|breadcrumb/i.test(label)) {
    const examples=screens.length>=2 ? list(screens.slice(0,3).map(c=>words(c.name))) :
      routes.length>=2 ? list(routes.slice(0,3)) : list(distinct(navigation.map(binding),v=>v).slice(0,3))
    const count=screens.length>=2 ? screens.length+' page or screen modules' :
      routes.length>=2 ? routes.length+' route declarations' : navigation.length+' navigation bindings'
    const paths=list(controls.slice(0,2).map(c=>words(c.name)))
    const signals=controls.length && screens.length>=2 ? ' Compare access through '+paths+'.' : ''
    const expectation=signals && controls.length>=2 ? 'People switching between '+paths+' may use different names for the same destination.' :
      'If destinations are organized around implementation categories, people may backtrack before finding the right one.'
    add({focus:'navigation',anchor:file,workflow:'Navigate from '+label,origins:Math.max(1,screens.length),
      title:'Help people choose a destination from '+label,
      hypothesis:expectation+' Grouping by task with consistent labels and a visible current location could improve first choices.',
      metric:'Use the same destination tasks in the current and proposed navigation. Increase correct first choices per attempt without increasing median return time.',
      reason:label+' references '+count+' including '+examples+'.'+signals+' Verify what appears together and where each choice leads.',
      traits:['context','clarity','speed'],evidence:[trace,...screens.slice(0,3),...controls.slice(0,2),...navigation.slice(0,3)]})
  } else {
    const selection=state.find(s=>/\b(query|filter|search|selected|selection|sort)\b/i.test(words(s.name)))
    if (selection && navigation.length && events.some(e=>/query|filter|search|select/i.test(binding(e)))) add({focus:'return',anchor:file,workflow:'Navigate back to '+label,
      title:'Keep the prior selection visible on return to '+label,
      hypothesis:'If opening a detail loses the prior result set, people may have to remember how to find the next item. Restoring the selection and focus could make resuming faster.',
      metric:'Compare median seconds from returning to selecting the next correct item. Require a decrease without more incorrect selections.',
      reason:label+' has both '+selection.name+' state and the '+binding(navigation[0])+' binding. Check what actually survives a round trip.',
      traits:['context','clarity','speed'],evidence:[selection,navigation[0]]})
  }
}

function cognitiveLoad({file,label,events,state}:Surface,add:Add) {
  // Count distinct local action families. Repeated rows, event counts and state
  // variables are not a measure of how many choices appear simultaneously.
  const choices=distinct(events.filter(e=>/^(add|apply|archive|change|choose|commit|configure|copy|create|delete|duplicate|edit|filter|insert|move|pick|remove|rename|reorder|save|select|sort|switch|toggle|update)\b/i.test(eventLabel(e))),
    e=>eventLabel(e).split(' ')[0])
  const modes=state.filter(s=>/\b(active|adding|checked|confirm|current|draft|editing|expanded|menu|open|pending|picking|selected|step)\b/i.test(words(s.name)))
  if (choices.length<5 || modes.length<3) return
  const examples=list(choices.slice(0,3).map(eventLabel))
  add({focus:'load',anchor:file,workflow:'Choose an action in '+label,
    title:'Separate common actions from setup in '+label,
    hypothesis:'Switching modes may force people to remember which actions apply to their selection. Keeping the active target visible and grouping related commands could reduce wrong-mode choices.',
    metric:'Compare wrong first actions per task after a mode switch. Require fewer errors than today and no increase in time to find less frequent actions.',
    reason:label+' names '+choices.length+' distinct action verbs including '+examples+', alongside '+list(modes.slice(0,2).map(s=>s.name))+' state. Check which choices are actually visible together.',
    traits:['clarity','context','speed'],evidence:[...choices.slice(0,5),...modes.slice(0,2)]})
}

function accessibility({file,label,events,consumers,findings}:Surface,add:Add) {
  const signals=findings.filter(f=>/^(design\.(clickable|focus|tab-order|heading-order))$/.test(f.rule))
  const drag=events.find(e=>e.name==='onDragStart'||e.name==='onDrop')
  if (!signals.length && (!drag || !events.some(e=>e.name==='onDragStart') || !events.some(e=>e.name==='onDrop'))) return
  const roots=consumers.slice(0,3)
  const reach=roots.length ? ' Inspect it from '+list(roots.map(screenLabel))+'.' : ''
  const problem=signals.length ? list([...new Set(signals.map(f=>f.rule))])+' flagged for review' :
    drag!.name+' binding'
  const keyboard=events.find(e=>/^onKey(Down|Up|Press)$/.test(e.name))
  const existing=keyboard ? ' The '+keyboard.name+' binding is also present. Check whether it covers this action.' : ''
  add({focus:keyboard?'parity':'access',anchor:file,workflow:'Use '+label+' by keyboard',origins:Math.max(1,consumers.length),
    title:'Keep focus and actions reachable in '+label,
    hypothesis:drag ? 'A drag gesture may be difficult to reproduce without precise pointer movement. A named control for choosing the same target could let more people finish independently.' :
      'People navigating by keyboard may lose their place or miss a control. A logical focus order with visible focus and named actions could let them complete the same task independently.',
    metric:'Compare the share of unassisted keyboard completions with the current flow. Require an increase without fewer successful pointer completions.',
    reason:label+' has '+problem+'.'+reach+existing+' Verify the rendered semantics, focus order and any existing keyboard alternative.',
    traits:['accessibility','clarity'],evidence:[...(drag?[drag]:[]),...signals.slice(0,5),...(keyboard?[keyboard]:[]),...roots]})
}

// A trace includes descendants, and an entry module often has its own trace.
// Analyze a binding once, at its source, even when reached from many parents.
export function analyze(baseline:Baseline,entries:Entry[]):Lead[] {
  const traces=[...baseline.workflow?.traces??[]].sort(bySite)
  const byFile=new Map(traces.map(t=>[t.file,t]))
  const label=(file:string)=>byFile.has(file) ? screenLabel(byFile.get(file)!) : fileLabel(file)
  const consumers=new Map<string,WorkflowTrace[]>()
  for (const trace of traces) {
    const direct=new Set(trace.components.filter(c=>c.relation==='direct').map(c=>c.file))
    for (const file of direct) {
      if (!consumers.has(file)) consumers.set(file,[])
      consumers.get(file)!.push(trace)
    }
  }
  const events=group(distinct(traces.flatMap(t=>t.events),bindingKey).sort(bySite),e=>e.file)
  const state=group(distinct(traces.flatMap(t=>t.state),s=>site(s)+'\0'+s.name).sort(bySite),s=>s.file)
  const effects=distinct(traces.flatMap(t=>[...t.nativeCalls,...t.writes]),
    e=>bindingKey(e.event)+'\0'+operation(e)).sort((a,b)=>bySite(a.event,b.event)||bySite(a,b))
  const localEffects=group(effects,e=>e.event.file)
  const findings=group([...baseline.findings].sort(bySite),f=>f.file)
  const rank=ranker(entries)
  const items=new Map<string,Lead>()
  const add=(candidate:Candidate)=>{
    const lead=rank(candidate)
    if (!items.has(lead.id)) items.set(lead.id,lead)
  }
  const covered=sharedActions(effects,label,state,add)
  for (const file of new Set([...byFile.keys(),...events.keys(),...localEffects.keys(),...consumers.keys()])) {
    const surface={file,label:label(file),trace:byFile.get(file),events:events.get(file)??[],state:state.get(file)??[],
      effects:localEffects.get(file)??[],consumers:consumers.get(file)??[],findings:findings.get(file)??[]}
    consequences(surface,covered,add)
    wayfinding(surface,add)
    cognitiveLoad(surface,add)
    accessibility(surface,add)
  }
  return [...items.values()].sort((a,b)=>b.score-a.score || compare(a.workflow,b.workflow) || compare(a.id,b.id))
}

export type WorkShapePair = {
  id: string
  columnSite: Site
  rowSite: Site
  columnLabel: string
  rowLabel: string
  question: string
  explanation: string
}

const SHAPE_STOP = new Set([
  'detail', 'details', 'assessment', 'summary', 'signoff', 'checklist', 'queue', 'matrix',
  'table', 'grid', 'overview', 'list', 'across', 'item', 'record', 'page', 'view', 'screen', 'panel'
])

function shapeNouns(trace: WorkflowTrace) {
  const tokens = [
    ...relevantWords(fileLabel(trace.file)),
    ...relevantWords(screenLabel(trace)),
    ...trace.components.flatMap(c => relevantWords(words(c.name)))
  ]
  return new Set(tokens.filter(t => t.length >= 4 && !SHAPE_STOP.has(t)))
}

export function detectWorkShapes(traces: WorkflowTrace[]): WorkShapePair[] {
  const sorted = [...traces].sort(bySite)
  const classified: { trace: WorkflowTrace; shape: 'column' | 'row'; nouns: Set<string>; comps: Set<string>; writes: Set<string> }[] = []

  for (const trace of sorted) {
    const labelText = trace.file + ' ' + trace.screens.join(' ')
    const isRow = /(?:Queue|Matrix|Table|Grid|Overview|List|Across)\b/i.test(labelText)
    const isColName = /(?:Detail|Summary|Signoff|Checklist)\b/i.test(labelText)
    const sectionComps = trace.components.filter(c => /(?:Section|Checklist|Signoff|Controls)$/i.test(c.name)).length
    const isCol = isColName || (sectionComps >= 2 && !isRow)
    if (isCol && !isRow) {
      classified.push({
        trace,
        shape: 'column',
        nouns: shapeNouns(trace),
        comps: new Set(trace.components.map(c => c.file)),
        writes: new Set(trace.writes.map(w => w.kind))
      })
    } else if (isRow && !isColName) {
      classified.push({
        trace,
        shape: 'row',
        nouns: shapeNouns(trace),
        comps: new Set(trace.components.map(c => c.file)),
        writes: new Set(trace.writes.map(w => w.kind))
      })
    }
  }

  const columns = classified.filter(c => c.shape === 'column')
  const rows = classified.filter(c => c.shape === 'row')
  const pairs: WorkShapePair[] = []
  const seen = new Set<string>()

  for (const col of columns) {
    for (const row of rows) {
      const sharedNoun = [...col.nouns].some(n => row.nouns.has(n))
      const sharedComp = [...col.comps].some(c => row.comps.has(c))
      const sharedWrite = [...col.writes].some(w => row.writes.has(w))
      if (!sharedNoun && !sharedComp && !sharedWrite) continue
      const key = col.trace.file + '\0' + row.trace.file
      if (seen.has(key)) continue
      seen.add(key)
      const columnLabel = screenLabel(col.trace)
      const rowLabel = screenLabel(row.trace)
      pairs.push({
        id: 'shape-' + createHash('sha256').update(JSON.stringify([col.trace.file, row.trace.file])).digest('hex').slice(0, 12),
        columnSite: { file: col.trace.file, line: col.trace.line },
        rowSite: { file: row.trace.file, line: row.trace.line },
        columnLabel,
        rowLabel,
        question: `Two people touch the same records in opposite directions (${columnLabel} finishes one record down the column; ${rowLabel} audits one requirement across rows). Which role works more often vs. handles exceptions, and do changes stay in sync?`,
        explanation: `${columnLabel} and ${rowLabel} pivot the same underlying records on column vs. row. Check whether updates or exceptions recorded in one view remain immediately visible in the other.`
      })
    }
  }

  return pairs.sort((a, b) => compare(a.columnSite.file, b.columnSite.file) || compare(a.rowSite.file, b.rowSite.file))
}
