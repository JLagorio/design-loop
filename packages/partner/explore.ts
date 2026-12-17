import {destructiveAction} from './safeguards.js'
import {createHash} from 'node:crypto'
import type {Opportunity, Option} from './types.js'

type Lead = Omit<Opportunity,'options'>

// Model a proposed task, never an assertion about the application's state machine.
// Use the same verbs, fixtures and transitions in all four trials.
function scenario({workflow,traits,related}:Lead) {
  const keyboard=traits.includes('accessibility')
  const path=/^(navigate|open|read|visit|jump|go|switch|browse)\b/i.test(workflow)
  const destructive=destructiveAction(workflow)
  const removal=/\bdiscard\b/i.test(workflow)?'Discard':/\bpurge\b/i.test(workflow)?'Purge':'Remove'
  const discardFile=destructive && /\bdiscard\b.*\bfile\b/i.test(workflow)
  const caution=destructive || traits.includes('confirmation')
  const pick=/^(choose|select|find|search|filter)\b/i.test(workflow)
  const write=/^(save|persist|commit|submit|write|edit|update)\b/i.test(workflow)
  const create=/^(add|create|new|insert)\b/i.test(workflow)
  const naming=/^(rename|commit rename|set\b.*\b(title|name))\b/i.test(workflow)
  const recovery=traits[0]==='recovery'
  const partial=recovery && related ? related : undefined
  const filename=naming && !partial && /^rename\b/i.test(related??'')
  const field=!destructive && !keyboard && (create || naming || write) ?
    create?'Name':naming?'Title':'Draft text':''
  const original=create?'No new item':naming?'Juniper':'Follow up on Friday'
  const proposed=create || naming?'Juniper West':'Follow up on Monday'
  const source=path ? workflow.replace(/^navigate (from|back to) /i,'') : ''
  const origin=source===workflow?'Library':source
  const action=path?'Open':destructive?removal:keyboard?'Activate':pick?'Choose':write || naming?'Save':create?'Create':'Apply'
  const before=path?'Available':destructive?'Active':keyboard?'Ready':pick?'Available':write?'Draft':create?'Proposed':'Pending'
  const after=path?'Open':destructive?removal+' simulated':keyboard?'Active':pick?'Chosen':write || naming?'Saved':create?'Created':'Applied'
  const check=discardFile?'whether this restores a tracked file or removes a new file':
    related?`whether “${related}” is included`:path?'the destination and return path':caution?'the affected IDs and consequences':
    keyboard?'the focus order and control names':pick?'the distinguishing details':
    traits.includes('recovery')?'the pending and completed states':'the current and proposed states'
  return {path,keyboard,caution,destructive,discardFile,action,before,after,check,field,original,proposed,
    create,naming,filename,recovery,origin,related:partial?undefined:related,partial}
}

export function alternatives(item:Lead):Option[] {
  const {path,keyboard,caution,action,before,after,check,field,create,recovery,origin,discardFile,partial,filename}=scenario(item)
  const task=`“${item.workflow}”`
  if (field) {
    const input=field.toLowerCase()
    const location=create?'parent folder':'current item'
    const validation=partial?`Track ${task} and “${partial}” separately`:
      filename?`Show whether “${item.related}” changes the path or leaves the filename unchanged`:
      item.related?`Check ${check}`:field==='Draft text'?'Check that the draft is complete':'Check the name against existing entries'
    const recoveryStep=partial?
      ['Keep the draft visible after partial success. Verify which changes persisted, then retry only the failed step when safe.']:[]
    return [
      {
        id:'inline',title:create?'Create in the list':`Edit ${input} in place`,
        benefits:['speed','context'],costs:['confirmation'],
        steps:[`Start ${task} at the ${location} without leaving the list.`,
          `Enter the ${input} and commit in place.`,`${validation}. Show “${after}” or let the user retry with the same text.`,...recoveryStep],
        risk:`A quick commit leaves no separate review of the ${input} or its location.`
      },
      {
        id:'guided',title:create?'Name, then review':'Review the draft',
        benefits:['clarity','confirmation','accessibility'],costs:['speed','context'],
        steps:[`Open a focused field for ${task}.`,`${validation} and move to a separate review.`,
          `Confirm the ${location} and ${input} together, or return to editing.`,...recoveryStep],
        risk:`The review replaces the editor, adding a step to every correction.`
      },
      {
        id:'queue',title:create?'Stage for later':'Pending changes',
        benefits:recovery?['recovery','clarity','speed']:['recovery','speed'],costs:['context'],
        steps:[`Stage ${task} without changing the ${location}.`,
          `Show the proposed ${input} as pending. Resume or edit it after an interruption.`,
          `${validation}. Confirm once. Retry only the failed step.`],
        risk:partial?'The operations may depend on each other. Verify their order and whether a separate retry is safe.':
          `People may mistake a pending ${input} for a completed change after they leave the editor.`
      },
      {
        id:'split',title:item.related?'Preview scope':create?'Preview placement':'Before and after',
        benefits:caution?['context','clarity','confirmation']:['context','clarity'],costs:['speed'],
        steps:[`Keep the ${location} visible alongside the editor for ${task}.`,
          `Compare the ${input} with ${create?'existing names in the same folder':'the saved version'} while typing.`,
          `${validation}. Confirm once, then verify the result or undo.`,...recoveryStep],
        risk:`Stacked panes can hide the ${location} while the keyboard is open.`
      }
    ]
  }
  const pending=path?'shortlist':keyboard?'list of marked controls':'work queue'
  return [
    {
      id:'inline',title:path?'Open and return':keyboard?'Named row actions':'Act in place',
      benefits:['speed','context'],costs:['confirmation'],
      steps:[
        path?`List destinations in ${origin} for ${task}.`:`Keep ${task} in the current list with an action beside each ID.`,
        discardFile?`Show ${check} beside the direct action.`:`${action} directly from the row${keyboard?' with Enter':''}.`,
        path?`Back restores focus to the same link in ${origin}.`:`Check for “${after}” or retry the same ID without reselecting it.`
      ],
      risk:caution?'An accidental activation skips review. Reject this path if the effect cannot be reversed.':
        `Two similar names can send ${task} to the wrong target before the difference is visible.`
    },
    {
      id:'guided',title:path?'Guided route':keyboard?'Focus sequence':'Review first',
      benefits:['clarity','confirmation','accessibility'],costs:['speed','context'],
      steps:[
        `Choose one target for ${task} in a linear list.`,
        `Move focus to a separate review of ${check}.`,
        `Go back to change the ID or confirm “${action}”. Retry from the review if it fails.`
      ],
      risk:`Review hides the other choices. Repeating ${task} adds a separate stop for every ID.`
    },
    {
      id:'queue',title:path?'Saved destinations':keyboard?'Mark with keys':'Stage a batch',
      benefits:recovery?['recovery','speed','clarity']:['recovery','speed'],costs:['context'],
      steps:[
        `Stage targets for ${task} in a ${pending}.`,
        `Resume with the same IDs and remove any stale entries.`,
        caution?`Review ${check}. Confirm “${action}” for the named IDs before acting.`:
          `${action} the staged set together. Keep failed IDs for retry.`
      ],
      risk:`The ${pending} can outlive its context. Recheck ${check} before acting on the whole set.`
    },
    {
      id:'split',title:path?'Compare routes':keyboard?'Preview focus':'Compare effects',
      benefits:caution?['context','clarity','confirmation']:['context','clarity'],costs:['speed'],
      steps:[
        `Show both candidates for ${task} with ${check} side by side.`,
        `Select one ID and preview the transition from “${before}” to “${after}”.`,
        `Confirm the choice with both IDs visible. Return to the comparison after an error.`
      ],
      risk:`On narrow screens the previews stack. The user may have to remember ${check} across a scroll.`
    }
  ]
}

// Project data only appears in escaped HTML. The application code below is
// constant across projects, so the CSP can allow only those exact bytes.
const text=(s:string)=>s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'')
  .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const hash=(s:string)=>"'sha256-"+createHash('sha256').update(s).digest('base64')+"'"
const records=[{id:'41',time:'11:20',folder:'Inbox'},{id:'14',time:'08:40',folder:'Archive'}]

type Scenario = ReturnType<typeof scenario>

function scope(related?:string) {
  return related?`<label class="scope"><input type="checkbox"> Also run “<span>${text(related)}</span>”</label>`:''
}

function editor(mode:string,{field,action,create,original,proposed,related,filename}:Scenario) {
  const inline=mode==='inline',split=mode==='split',queue=mode==='queue'
  const direct=inline || split
  const context=create?'Archive':'Archive / Juniper'
  const current=create?'Contains Juniper East':original
  const enter=`<label class="field">${field}<input type="text" value="${proposed}" maxlength="100" autocomplete="off" spellcheck="false" data-unique="${field!=='Draft text'}" aria-describedby="preview-${mode}"></label>`
  const heading=inline?context:split?'Compare changes':queue?'Prepare a change':'1 of 2 · Edit'
  const entry=filename?`<label class="scope">Simulated entry point
    <select><option value="title">Title editor</option><option value="file">File browser</option></select></label>`:scope(related)
  return `<div class="sketch editor" data-mode="${mode}" data-target="${context}" hidden>
    <div class="choices">
      <h3>${heading}</h3>
      ${split?`<div class="targets"><div class="target"><strong>${context}</strong><p>${current}</p></div>
        <div class="target">${enter}</div></div>`:
        `${inline?'':`<small>${context}</small>`}${enter}`}
      ${entry}<p class="effect" id="preview-${mode}" aria-live="polite"></p>
      <button class="primary" data-id="draft" aria-describedby="preview-${mode}">${direct?action:queue?'Stage change':'Review'}</button>
    </div>
    ${direct?'':`<div class="review" hidden>
      <h3>${queue?'Pending change':'2 of 2 · Review'}</h3>
      <small>${context}</small><p class="draft-value"></p><p class="effect"></p>
      <div class="row"><button class="primary" data-act="commit">${action}</button><button data-act="cancel">Edit</button></div>
    </div>`}
  </div>`
}

function effects({discardFile,before,after}:Scenario) {
  return records.map(r=>({...r,
    initial:discardFile?r.folder==='Archive'?'Tracked, modified':'New, untracked':before,
    result:discardFile?r.folder==='Archive'?'Previous version restored':'New file removed':after
  }))
}

function sketch(option:Option,task:Scenario) {
  const {action,before,after,path,origin}=task
  const queue=option.id==='queue',inline=option.id==='inline',guided=option.id==='guided'
  const custom=!queue && !inline && !guided && option.id!=='split'
  if (task.field && !custom) return editor(option.id,task)
  const pick=inline?action:queue?'Stage':guided?'Review':'Select'
  const prompt=custom?'Walkthrough · Choose a test target':inline?path?text(origin):'Recent items':queue?path?'Build a shortlist':'Stage items for review':
    guided?'1 of 2 · Choose a target':path?'Compare destinations':'Compare both targets'
  const targets=effects(task).map(({id,time,folder,initial,result})=>`<div class="target">
    <div><strong>Juniper · #${id}</strong><small>${folder} · ${time}</small>
    ${option.id==='split' || task.discardFile?`<p>${path?`${text(origin)} → ${folder} → Juniper`:`${initial} → ${result}`}</p>`:''}</div>
    <button data-id="${id}"><span>${pick}</span> #${id}</button></div>`).join('')
  return `<div class="sketch" data-mode="${custom?'custom':text(option.id)}" hidden>
    <div class="choices"><h3>${prompt}</h3>${scope(task.related)}<div class="targets">${targets}</div></div>
    ${inline?'':`<div class="review" hidden>
      <h3>${custom?'Walkthrough':guided?'2 of 2 · Review':queue?path?'Shortlist':'Work queue':'Selected target'}</h3>
      <strong class="ids"></strong><p class="effect"></p>
      ${custom?option.steps.map((s,i)=>`<p class="step">Step ${i+1} of ${option.steps.length} · ${text(s)}</p>`).join(''):
        task.discardFile?effects(task).map(r=>`<p data-impact="${r.id}">#${r.id} · ${r.initial} → ${r.result}</p>`).join(''):
          `<p>${before} → ${after}${path?` · Back returns to ${text(origin)}`:''}</p>`}
      <div class="row">
      ${custom?'<button class="primary" data-act="next">Next step</button><button data-act="previous">Previous step</button>':''}
      <button class="primary" data-act="commit">${queue && task.caution?'Confirm and '+action.toLowerCase():action} ${queue?'staged items':'selection'}</button>
      <button data-act="cancel">${custom?'Cancel':guided?'Back':queue?'Clear queue':'Deselect'}</button></div>
    </div>`}
  </div>`
}

export function prototype(item:Opportunity,recommended:string):string {
  const task=scenario(item)
  const options=item.options
  const label=(o:Option,i:number)=>`<span class="letter">${String.fromCharCode(65+i)}</span> ${text(o.title)}`
  const policy=`default-src 'none'; style-src ${hash(styles)}; script-src ${hash(script)}; base-uri 'none'; form-action 'none'`
  const target=task.path?'Open the Juniper in Archive. Return to '+task.origin+'.':
    task.action+' #14, the earlier Juniper. Leave #41 unchanged.'+(task.keyboard?' Use Tab and Enter.':'')
  const goal=task.create?'Create “Juniper West” in Archive.':task.naming?'Change the title from “Juniper” to “Juniper West”.':
    'Change the draft from “'+task.original+'” to “'+task.proposed+'”.'
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${text(item.workflow)} · Design Loop simulation</title>
<style>${styles}</style></head>
<body><main>
<header class="row between"><strong>Design Loop / Prototype</strong><span>Offline simulation · Synthetic data only</span></header>
<h1>${text(item.workflow)}</h1>
<p class="lede">${text(item.title)}</p>
<noscript>The comparison below works offline. Enable JavaScript to try the simulation.</noscript>
<section id="trial" aria-label="Interactive simulation" hidden>
  <div class="grid" id="options" role="group" aria-label="Choose a design">
    ${options.map((o,i)=>`<button aria-pressed="${o.id===recommended}">${label(o,i)}${o.id===recommended?'<small>Recommended</small>':''}</button>`).join('')}
  </div>
  <div class="desk">
    <aside>
      <h2>Try the same task</h2>
      <p id="target-goal">${text(target)}</p>
      <p id="field-goal">${text(goal)} ${task.field==='Draft text'?'Try editing the draft before an interruption.':'“Juniper East” is already taken.'}</p>
      ${task.filename?'<p>Keep the filename unchanged. Compare the two simulated entry points.</p>':
        task.related?`<p>Keep “${text(task.related)}” separate.</p>`:''}
      ${task.partial?`<p>Try a failure after “${text(item.workflow)}”. Retry only “${text(task.partial)}”.</p>`:''}
      <label><input type="checkbox" id="fault"> Fail next action</label>
      <div class="row"><button data-act="pause">Interrupt</button><button data-act="reset">Reset trial</button></div>
      <small>Each design keeps its own progress until reset or reload. Nothing leaves this page.</small>
    </aside>
    <div id="stage">
      <div id="status" role="status" tabindex="-1"></div>
      ${options.map(o=>sketch(item.id.startsWith('proposal-')?{...o,id:'custom'}:o,task)).join('')}
      <div id="paused" hidden><p>The original task is on hold. Resume to check what was retained.</p>
        <button class="primary" data-act="resume">Resume</button></div>
      <div id="error" hidden>
        ${task.partial?`<p id="partial">“${text(item.workflow)}” completed once. “${text(task.partial)}” is pending. Only the pending step will run again.</p>`:
          '<p>No action completed. Retry without re-entering your work or cancel to revise it.</p>'}
        <div class="row"><button class="primary" data-act="retry">${task.partial?'Retry pending step':'Retry'}</button>
        ${task.partial?'':'<button data-act="cancel">Cancel</button>'}</div></div>
      <div id="done" hidden>
        <div id="receipt"><h3>${task.after} · ${task.create?'Archive':'Archive / Juniper'}</h3><p id="value"></p></div>
        <div id="results">
        ${effects(task).map(({id,folder,initial,result})=>`<p class="result" data-record="${id}">${folder} / Juniper · #${id} <strong>${initial}</strong><strong>${result}</strong></p>`).join('')}
        </div>
        ${task.partial?`<p>“${text(item.workflow)}” completed <span id="first-count"></span> time. “${text(task.partial)}” completed once.</p>`:''}
        <p id="final-effect"></p>
        <button data-act="undo">${task.path?'Back':task.destructive?'Undo simulation':'Undo'}</button>
      </div>
    </div>
  </div>
</section>
<section aria-labelledby="compare">
  <h2 id="compare">Compare the trade-offs</h2>
  <p>These are predictions to test. The simulation provides no evidence of usability or real reversibility.</p>
  <div class="grid">
    ${options.map((o,i)=>`<article>
      <h3>${label(o,i)}</h3>
      ${o.id===recommended?'<strong class="recommended">Recommended for testing</strong>':''}
      <ol>${o.steps.map(s=>`<li>${text(s)}</li>`).join('')}</ol>
      <p><b>Benefits</b> · ${text(o.benefits.join(', '))}</p><p><b>Costs</b> · ${text(o.costs.join(', '))}</p>
      <p class="risk">${text(o.risk)}</p>
    </article>`).join('')}
  </div>
</section>
<footer><h2>Hypothesis</h2><p>${text(item.hypothesis)}</p>
  <p><b>Measure</b> · ${text(item.metric)}</p></footer>
</main><script>${script}</script></body></html>`
}

const script=`
const one = selector => document.querySelector(selector)
const tabs = Array.from(document.querySelectorAll('#options button'))
const views = Array.from(document.querySelectorAll('.sketch'))
const initial = () => ({ids:[],step:0,phase:'edit',paused:false,fault:false,firstCount:0})
const trials = views.map(initial)
let active = Math.max(0,tabs.findIndex(tab => tab.getAttribute('aria-pressed') === 'true'))

function render(message) {
  const {ids,step,phase,paused,fault} = trials[active]
  const view = views[active]
  const mode = view.dataset.mode
  const input = view.querySelector('.field input')
  const related = view.querySelector('.scope input')
  const entry = view.querySelector('.scope select')
  const rename = entry?.value === 'file' && input.value.trim() !== 'Juniper'
  const effect = entry ? (rename ? 'Archive/Juniper.md → Archive/' + (input.value.trim() || '…') + '.md' :
    'Archive/Juniper.md · Filename unchanged') :
    related ? (related.checked ? 'Included · ' : 'Excluded · ') + view.querySelector('.scope span').textContent : ''
  const preview = entry ? effect : input ? view.dataset.target + ' · ' + (effect || 'Draft only') : effect
  view.querySelectorAll('.effect').forEach(p => p.textContent = preview)
  one('#final-effect').textContent = effect
  const targets = input ? (ids.length ? 'draft' : '') : ids.map(id => '#' + id).join(', ')
  const actions = view.querySelectorAll('[data-id]')
  const editing = !paused && phase === 'edit'
  tabs.forEach((tab,i) => {
    tab.setAttribute('aria-pressed',String(i === active))
    views[i].hidden = i !== active || !editing
  })
  one('#fault').checked = fault
  one('#field-goal').hidden = !input
  one('#target-goal').hidden = !!input
  one('#receipt').hidden = !input
  one('#results').hidden = !!input
  one('#fault').disabled = paused || phase === 'done'
  one('[data-act="pause"]').disabled = paused || phase === 'done'
  one('#paused').hidden = !paused
  one('#done').hidden = paused || phase !== 'done'
  one('#error').hidden = paused || phase !== 'error'
  const status = one('#status')
  status.dataset.phase = paused ? 'paused' : phase
  status.textContent = paused ? 'Interrupted' :
    phase === 'error' ? one('#partial') ? 'Partial completion' : 'Action failed for ' + targets :
    phase === 'done' ? rename || related?.checked ? 'Check the scope' : input ? (input.value.trim() === input.defaultValue ? 'Task complete' : 'Check the result') :
      (targets === '#14' ? 'Task complete' : 'Check the target') + ' · ' + targets :
    message || (targets ? 'Pending · ' + targets : '')
  if (one('#partial')) one('#first-count').textContent = String(trials[active].firstCount)
  for (const p of view.querySelectorAll('[data-impact]')) p.hidden = !ids.includes(p.dataset.impact)
  if (input) {
    one('#value').textContent = input.value.trim()
    const review = view.querySelector('.review')
    if (review) {
      view.querySelector('.choices').hidden = !!targets
      review.hidden = !targets
      review.querySelector('.draft-value').textContent = input.value.trim()
    }
    return
  }
  if (phase === 'done') {
    for (const row of document.querySelectorAll('.result')) {
      const changed = ids.includes(row.dataset.record)
      row.firstElementChild.hidden = changed
      row.lastElementChild.hidden = !changed
    }
  }
  if (mode === 'inline') return
  view.querySelector('.choices').hidden = !!targets && (mode === 'guided' || mode === 'custom')
  view.querySelector('.review').hidden = !targets
  view.querySelector('.ids').textContent = 'Juniper · ' + targets
  for (const button of actions) {
    const selected = ids.includes(button.dataset.id)
    button.setAttribute('aria-pressed',String(selected))
    if (mode === 'queue') button.firstElementChild.textContent = selected ? 'Unstage' : 'Stage'
  }
  if (mode === 'custom') {
    const steps = view.querySelectorAll('.step')
    steps.forEach((p,i) => p.hidden = i !== step)
    view.querySelector('[data-act="next"]').hidden = step >= steps.length - 1
    view.querySelector('[data-act="previous"]').hidden = step === 0
    view.querySelector('[data-act="commit"]').hidden = step < steps.length - 1
  }
}

tabs.forEach((tab,i) => tab.addEventListener('click', () => {
  active = i
  render()
}))
one('#fault').addEventListener('change', event => trials[active].fault = event.target.checked)
one('#stage').addEventListener('change', event => {
  if (event.target.closest('.scope')) render()
})
one('#stage').addEventListener('input', event => {
  if (event.target.matches('.field input') && views[active].querySelector('.scope select')) render()
})
one('.desk').addEventListener('click', event => {
  const button = event.target.closest('button')
  if (!button) return
  const state = trials[active]
  const mode = views[active].dataset.mode
  const input = views[active].querySelector('.field input')
  const {act,id} = button.dataset
  const previous = state.ids[0]
  let message = ''
  if (input && id) {
    const value = input.value.trim()
    if (!value || value.toLowerCase() === 'juniper east' && input.dataset.unique === 'true') {
      one('#status').textContent = value ? 'Name already taken. Choose a different name.' : 'Enter text before continuing.'
      one('#status').dataset.phase = 'error'
      input.focus()
      return
    }
  }
  if (id) {
    const toggled = state.ids.includes(id) ? state.ids.filter(x => x !== id) : [...state.ids,id]
    state.ids = mode === 'queue' ? toggled : [id]
  }
  if ((id && (mode === 'inline' || input && mode === 'split')) || act === 'commit' || act === 'retry') {
    if (one('#partial') && act !== 'retry') state.firstCount++
    state.phase = state.fault ? 'error' : 'done'
    state.fault = false
  }
  if (act === 'pause' || act === 'resume') state.paused = act === 'pause'
  if (act === 'next') state.step++
  if (act === 'previous') state.step--
  if (act === 'cancel' || act === 'undo' || act === 'reset') {
    trials[active] = initial()
    if (input && act !== 'cancel') input.value = input.defaultValue
    const related = views[active].querySelector('.scope input')
    if (related && act !== 'cancel') related.checked = false
    const entry = views[active].querySelector('.scope select')
    if (entry && act !== 'cancel') entry.value = 'title'
    message = act === 'undo' ? 'Original state restored' : act === 'reset' ? 'Trial reset' :
      input ? 'Draft retained' : 'Selection cleared'
  }
  render(message)
  if (act === 'resume' && input && input.getClientRects().length) {
    const choices = input.closest('.choices')
    const effect = choices.querySelector('.effect')
    effect.textContent = 'Draft resumed · ' + effect.textContent
    one('#status').textContent = effect.textContent
    input.focus({preventScroll:true})
    choices.scrollIntoView({block:'center'})
    return
  }
  // Keep a staged row in reach. Restore focus to the original target after
  // cancellation or undo. Announce changed panels before their next action.
  if (id && mode === 'queue' && !input) return
  const original = Array.from(views[active].querySelectorAll('[data-id]')).find(b => b.dataset.id === previous)
  if (input && message) input.focus()
  else if (message && original) original.focus()
  else if (id && mode === 'split' && !input) views[active].querySelector('[data-act="commit"]').focus()
  else if (one('#status').textContent) one('#status').focus()
  else views[active].querySelector('[data-id]').focus()
})
render()
one('#trial').hidden = false
`

const styles=`
*{box-sizing:border-box}
[hidden]{display:none!important}
:root{--ink:#173738;--muted:#526563;--green:#146048;--line:#cdd8d3;--soft:#eaf4ed}
body{margin:0;background:#f7f7f2;color:var(--ink);font:16px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
main{width:min(1160px,92%);margin:auto;padding-bottom:3rem}
header{border-bottom:1px solid var(--line);padding:1.2rem 0;color:var(--muted);font-size:.9rem}
header strong{color:var(--green);letter-spacing:.025em}
h1,h2,h3,p{margin:0}
h1{font:normal clamp(2rem,5vw,3.3rem)/1.1 Georgia,serif;letter-spacing:-.035em;margin:1.8rem 0 .5rem}
h2{font-size:1.3rem;letter-spacing:-.035em}
h3{font-size:1.06rem;letter-spacing:-.02em}
.lede{font-size:1.1rem;color:var(--muted);margin-bottom:1.6rem}
.grid,.desk,[data-mode="split"] .targets{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1rem}
.row,.target,.result,label{display:flex;align-items:center;gap:.55rem;flex-wrap:wrap}
.between,.target,.result{justify-content:space-between}
small{display:block;color:var(--muted);font-size:.86rem}
button,label{min-height:44px;cursor:pointer}
button{border:1px solid #849890;background:white;color:var(--ink);font:600 .95rem/1.25 system-ui,sans-serif;padding:.6rem .95rem;border-radius:.5rem}
button:hover{background:var(--soft);border-color:var(--green)}
button:disabled{opacity:.6;cursor:default}
:focus-visible{outline:3px solid #265acf;outline-offset:3px}
button[aria-pressed=true],.primary{background:var(--green);color:white;border-color:var(--green)}
.primary:hover{background:#104737}
#options button{text-align:left;position:relative;padding-left:3rem;min-height:66px}
#options small{font-size:.76rem;margin-top:.15rem;color:inherit;font-weight:500}
.letter{font:600 .9rem/1.7rem ui-monospace,monospace;display:inline-block;width:1.7rem;text-align:center;background:var(--soft);color:var(--green);border-radius:50%}
button .letter{position:absolute;left:.75rem;top:calc(50% - .85rem)}
.desk{grid-template-columns:minmax(0,1fr) minmax(0,2fr);margin:1rem 0 2rem;border:1px solid var(--line);background:white;border-radius:.75rem;overflow:hidden;gap:0}
aside,#stage{padding:clamp(1rem,2.7vw,2rem)}
aside{background:var(--soft)}
aside p{margin-top:.5rem}
aside small,#stage .row,#paused button,#done button{margin-top:1rem}
label{margin:.75rem 0;font-weight:600;font-size:.95rem}
input{width:1.15rem;height:1.15rem;accent-color:var(--green)}
.field{display:block;width:100%}
.field input{display:block;width:100%;min-width:0;height:46px;padding:.5rem .75rem;color:var(--ink);font:400 1rem system-ui,sans-serif;border:1px solid #849890;border-radius:.4rem;margin-top:.4rem}
.field input:focus{outline:3px solid #265acf;outline-offset:2px}
.effect:not(:empty){padding:.6rem .9rem;background:var(--soft);margin-block:.65rem}
.scope{display:block;min-height:32px;margin-bottom:0}
.scope input{vertical-align:middle}
.scope select{display:block;width:100%;padding:.35rem;min-height:44px;font:inherit;color:inherit;background:white;border:1px solid #849890;border-radius:.4rem}
[data-mode="split"] [data-id="draft"]{margin-top:.85rem}
#status:not(:empty){background:var(--soft);padding:.6rem 1rem;margin-bottom:1rem;color:var(--green);font-weight:650}
#status[data-phase=error],#status[data-phase=paused]{background:#fff1da;color:#85380f}
.target,.result{border-top:1px solid var(--line);padding:1rem 0}
.targets,.review{margin-top:1rem}
.review{border-left:3px solid var(--green);padding-left:1rem}
.ids{display:block;margin:.45rem 0}
[data-mode="split"] .targets{grid-template-columns:repeat(2,minmax(0,1fr))}
[data-mode="split"] .target{border:1px solid var(--line);border-radius:.5rem;padding:1rem;align-items:start;flex-direction:column}
[data-mode="split"] p{margin-top:.6rem}
section>p,ol,.risk{color:var(--muted)}
article{margin-top:1rem;border-top:2px solid var(--ink);padding-top:1rem;font-size:.93rem}
ol{padding-left:1.3rem}
li+li,article p{margin-top:.5rem}
.risk{border-top:1px solid var(--line);padding-top:.75rem}
.recommended{display:block;margin-top:.5rem;color:var(--green)}
footer{border-top:1px solid var(--line);margin-top:2rem;padding-top:1.5rem}
footer p{margin-top:.5rem;max-width:85ch}
@media(max-width:940px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}.desk{grid-template-columns:minmax(0,1fr) minmax(0,1.5fr)}}
@media(max-width:720px){.desk{grid-template-columns:minmax(0,1fr)}.grid{gap:.5rem}}
@media(max-width:490px){
  [data-mode="split"] .targets,section[aria-labelledby] .grid{grid-template-columns:minmax(0,1fr)}
  .editor .targets{margin:0;gap:0}
  .editor[data-mode="split"] .target{display:block;border:0;padding:0}
  .editor[data-mode="split"] .target p{display:none}
  .editor .field,.editor .scope{margin:.25rem 0}
  .editor .choices .effect:not(:empty){font-size:.9rem;line-height:1.3;margin:.4rem 0;padding:.35rem .5rem}
  .editor[data-mode="split"] [data-id="draft"]{margin-top:0}
  #options button{padding:.6rem;font-size:.88rem}button .letter{position:static;margin-right:.25rem}
  h1{margin-top:1rem}.lede{margin-bottom:1rem}
}
`
