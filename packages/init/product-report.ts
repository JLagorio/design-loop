import {createHash} from 'node:crypto'
import type {ProductArea,ProductReport} from './finish-types.js'
import type {Finding} from './types.js'
import type {WorkflowTrace} from './traces.js'

// Keep all project-derived text in the document. The two executable blocks
// are constant across repositories and explicitly authorized by their hashes.
const text=(value:unknown)=>String(value??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'')
  .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const hash=(content:string)=>"'sha256-"+createHash('sha256').update(content).digest('base64')+"'"
const number=(value:number)=>Number.isSafeInteger(value)&&value>=0 ? value.toLocaleString('en-US') : '—'
const qty=(n:number,unit:string,plural=unit+'s')=>number(n)+' '+(n===1?unit:plural)
const code=(s:string)=>'<code>'+text(s)+'</code>'
const site=(s:{file:string,line:number})=>code(s.file+':'+s.line)
const named=(label:string,body?:string)=>body?'<div class="note"><b>'+label+'</b><p>'+text(body)+'</p></div>':''
const metric=(value:string,label:string)=>'<div><dt>'+label+'</dt><dd>'+value+'</dd></div>'
const datum=(label:string,value:string)=>'<div><dt>'+label+'</dt><dd>'+value+'</dd></div>'
const list=(items:string[])=>'<ul>'+items.map(item=>'<li>'+text(item)+'</li>').join('')+'</ul>'
const status=(state:ProductArea['state'])=>({
  'source-checked':'Source checked',stale:'Stale',invalid:'Invalid',unresolved:'Unresolved',pending:'Pending'
})[state]
const current=(area:ProductArea)=>area.state==='source-checked'||area.state==='unresolved'
const hasGap=(area:ProductArea)=>area.state==='source-checked' && (!!area.gap || !area.test)
const steps={
  stale:'Recheck the previous account against this revision.',
  invalid:'Resolve the citation or formatting issue, then check the account again.',
  unresolved:'Follow the open question through the implementation.',
  pending:'Check a task in source and record how it affects a user or caller.',
  'source-checked':''
}
function links(a:ProductArea) {
  const parts:string[]=[]
  if (/^areas\/[a-z0-9]+(?:-[a-z0-9]+)*-[a-f0-9]{12}\.md$/.test(a.page))
    parts.push('<a href="../'+a.page+'">Area map</a>')
  const path=a.path?.replace(/^\.design-loop\//,'')
  if (current(a)&&/^knowledge\/[a-z0-9]+(?:-[a-z0-9]+)*-[a-f0-9]{12}\.md$/.test(path))
    parts.push('<a href="../'+path+'">Source account</a>')
  return parts.length?'<p class="local">'+parts.join('')+'</p>':''
}

function areaRow(a:ProductArea,i:number) {
  const checked=a.state==='source-checked',usable=current(a)
  const title=usable && a.task ? a.task : a.id
  const refs=usable && a.sources.length ? '<div class="refs">'+a.sources.map(code).join(' ')+'</div>' : ''
  const progress=checked?'checked':'open'
  const follow=checked?'':named('Next check',a.state==='unresolved'&&a.next || steps[a.state])
  const issue=usable?a.unknown:a.reason
  return `<details class="area" id="area-${i}" data-progress="${progress}" data-evidence="${hasGap(a)?'gap':checked&&a.test?'test':'none'}">
    <summary><span class="summary-text">${title===a.id?'':'<small>'+text(a.id)+'</small>'}<strong>${text(title)}</strong></span>
      <span class="tag ${progress}">${text(status(a.state)||'Unknown')}${hasGap(a)?' · Test gap':''}</span></summary>
    <div class="body">
      <p class="meta">${qty(a.files,'file')} · ${qty(a.components,'component')} · ${qty(a.findings,'static finding')}</p>
      ${checked?named('Observed in source',a.behavior)+named('Consequence',a.consequence)+named('Risk to check',a.risk):''}
      ${named(usable?'Open question':'Account status',issue)}${follow}${refs}
      ${checked&&a.test?'<div class="test"><b>Test reference</b> '+code(a.test)+'<p>'+text(a.assertion)+'</p></div>':''}
      ${checked?named('Test gap',a.gap || (!a.test?'No test reference supplied.':'')):''}
      ${links(a)}
    </div>
  </details>`
}

// Prioritize distinct areas where the owner can run a concrete check.
// This excerpt does not remove any area from the searchable survey.
function priorities(areas:ProductArea[],findings:Finding[]) {
  const selected=areas.map((a,i)=>({a,i})).filter(({a})=>
    (a.state==='source-checked' && a.task && (a.risk||a.gap)) ||
    (a.state==='unresolved' && a.task && a.next))
    .sort((x,y)=>Number(y.a.state==='unresolved')-Number(x.a.state==='unresolved')||
      Number(hasGap(y.a))-Number(hasGap(x.a))||y.a.findings-x.a.findings||x.i-y.i).slice(0,3)
  const risk=selected.map(({a,i},n)=>`<article>
    <div class="eyebrow"><span class="ordinal">0${n+1}</span>${text(a.id)}</div>
    <h3>${text(a.task)}</h3>
    <p>${text(a.state==='unresolved'?a.unknown:a.consequence||a.behavior)}</p>
    ${named(a.state==='unresolved'?'Next step':'Check',a.state==='unresolved'?a.next:a.gap||a.risk)}
    <a class="jump" href="#area-${i}">Inspect evidence <span aria-hidden="true">↗</span></a></article>`)
  const used=new Set<string>()
  const fallback:string[]=[]
  for(const f of findings) {
    const scope=f.area||f.file
    if(used.has(scope)) continue
    used.add(scope)
    fallback.push(`<article><div class="eyebrow">${text(f.category)} · ${text(f.confidence)} confidence</div>
      <h3>${text(f.message)}</h3>${site(f)}${named('Check',f.action)}</article>`)
    if(fallback.length===3) break
  }
  const items=risk.length?risk:fallback
  if(!items.length) return ''
  return `<section id="priorities" aria-labelledby="priority-title"><h2 id="priority-title">${risk.length?'What to check next':'Static leads to investigate'}</h2>
    <p class="lead">${risk.length?'Open questions and gaps in test evidence take priority. Confirm the behavior in the running product.':
    'No current task account supplies a next check. These leads come from the static scan.'}</p>
    <div class="cards">${items.join('')}</div></section>`
}

function productDecisions(brief:ProductReport['partner']) {
  if(!brief) return ''
  const {review,questions,priorities,strategy,counts}=brief
  const cards=priorities.map((o,i)=>`<article>
    <div class="eyebrow">0${i+1} · ${text(o.state)}</div><h3>${text(o.title)}</h3>
    <p>${text(o.hypothesis)}</p>${named('Why here',o.reason)}${named('How to measure',o.metric)}
    ${named(o.changed?'Choice changed by prior decisions':'Candidate to test',o.recommendation??'No safe recommendation')}
    <p>${text(o.explanation)}</p><div class="refs">${o.evidence.map(site).join(' ')}</div>
    <p>${code(o.id)}</p></article>`).join('')
  return `<section id="decisions"><h2>Product decisions</h2>
    <p class="lead">${qty(counts.open,'open opportunity','open opportunities')} · ${qty(counts.changed,'ranking changed by feedback','rankings changed by feedback')} · ${qty(counts.stale,'stale record')}</p>
    <p>First choices on unfamiliar workflows · ${number(brief.accuracy.unseen.paired)} scored ·
      ${number(brief.accuracy.unseen.coldHits)} matched without preferences ·
      ${number(brief.accuracy.unseen.learnedHits)} matched with preferences.
      This measures agreement with recorded selections. Verify user outcomes separately.</p>
    <p>Product review · ${review.complete?'complete':'open'} · ${review.assignments.map(a=>text(a.role)+' '+text(a.state)).join(' · ')}</p>
    ${review.disagreements.map(d=>named('Challenge from '+text(d.role),d.critique+' '+d.counterexample)).join('')}
    ${review.priorChallenges.length?'<details><summary>Earlier challenges to recheck · '+number(review.priorChallenges.length)+'</summary>'+review.priorChallenges.map(d=>named(text(d.role),d.critique)).join('')+'</details>':''}
    <dl class="metrics">${Object.entries(strategy).map(([name,fact])=>metric(text(fact.status),text(name))).join('')}</dl>
    ${Object.entries(strategy).map(([name,fact])=>named(text(name),fact.value)).join('')}
    ${questions.length?'<h3>Questions to resolve</h3>'+questions.map(q=>named(text(q.prompt),q.why)+'<div class="refs">'+q.evidence.map(site).join(' ')+'</div>').join(''):''}
    ${cards?'<h3>What to test</h3><p>These hypotheses need a comparison with the existing experience. Ask for a trial by opportunity ID.</p><div class="cards">'+cards+'</div>':''}
  </section>`
}

function traceSample(t:WorkflowTrace) {
  const calls=[...t.writes,...t.nativeCalls]
  const effect=calls.find(c=>c.event.file===t.file)??calls[0]
  const event=effect?.event??t.events.find(e=>e.file===t.file)??t.events[0]
  const control=t.components.find(c=>c.shared && (c.file===event?.file || c.relation==='direct'))??t.components.find(c=>c.shared)
  const test=t.tests.find(c=>c.target===effect?.file)??t.tests.find(c=>c.target===t.file)??t.tests[0]
  const action=event ? text(event.name)+' · '+site(event):'No event linked'
  let boundary='No supported write or native call linked'
  if(effect && 'kind' in effect) boundary=text(effect.kind)+' · '+site(effect)
  if(effect && 'command' in effect) {
    boundary='Native call '+code(effect.command)+' · '+site(effect)
    if(effect.targets?.length===1) boundary+='<br>Possible declaration · '+site(effect.targets[0])
    else boundary+='<br>No unique native declaration'
  }
  return `<article class="trace"><div class="eyebrow">Static path</div><h3>${text(t.screens[0]||t.routes[0]||t.file)}</h3>
    <dl class="pairs">
      ${datum('Entry',site(t))}
      ${datum('Event',action)}
      ${datum('Effect',boundary)}
      ${datum('Shared UI',control?text(control.name)+' · '+site(control):'No shared control linked')}
      ${datum('Related test',test?site(test):'No test linked')}
    </dl>
    ${t.gaps.length?'<details><summary>'+qty(t.gaps.length,'open question')+'</summary>'+list(t.gaps)+'</details>':''}</article>`
}

function paths(data:ProductReport) {
  const w=data.baseline.workflow
  if(!w?.traces.length) return '<p class="empty">No supported interactive path was detected. Map a real interaction in the host before inferring how users move through the product.</p>'
  const taken=new Set<string>()
  const samples:string[]=[]
  const rank=(t:WorkflowTrace)=>Number(!!(t.writes.length||t.nativeCalls.length))*4+
    Number(t.components.some(c=>c.shared))*2+Number(!!t.tests.length)
  const choices=w.traces.map(t=>({t,score:rank(t)})).sort((a,b)=>b.score-a.score)
  for(const {t} of choices) {
    if(taken.has(t.area)) continue
    taken.add(t.area)
    samples.push(traceSample(t))
    if(samples.length===2) break
  }
  return `<div class="row"><h3>Action paths</h3><a href="../intelligence/workflow-traces.json">All traces</a></div>
    <p class="lead">${qty(w.stats.traces,'entry module')} · ${number(w.stats.withEvents)} with events · ${number(w.stats.withTests)} with test links · ${number(w.stats.withGaps)} with gaps.</p>
    <div class="cards">${samples.join('')}</div>
    <p class="fine">Each example shows one source path. Shared components and tests may belong to another branch of the module. Confirm the active path, persistence and test outcomes separately.</p>`
}

function structure(data:ProductReport) {
  const b=data.baseline,c=b.counts,stats=b.stats,s=stats.system
  const metricRow=(label:string,n:number|undefined)=>typeof n==='number'?datum(label,number(n)):''
  const system=s?metricRow('Design tokens',s.tokens)+metricRow('Token aliases',s.aliases)+metricRow('Unresolved aliases',s.unresolved)+
    metricRow('Declared variants',s.variants)+metricRow('Bespoke styles',s.bespokeStyles):metricRow('Tokens',c.tokens)
  const architecture=metricRow('Dependency and symbol links',c.edges)+metricRow('Cycles',stats.architecture.cycles)+
    metricRow('Boundary crossings',stats.architecture.boundaryCrossings)+metricRow('Shared modules with I/O',stats.architecture.sharedWithIO)
  const lead=(category:string)=>{
    const f=b.findings.find(f=>category==='architecture'?f.category===category:['components','styles','design'].includes(f.category))
    return f?'<div class="note"><b>Static lead</b><p>'+text(f.message)+'</p>'+site(f)+(f.related?.length?' · Compare '+site(f.related[0]):'')+'</div>':''
  }
  return `<section id="structure" aria-labelledby="structure-title"><div class="eyebrow">Source analysis</div>
    <h2 id="structure-title">How the product fits together</h2>
    ${b.stack.length?'<p class="lead">'+b.stack.map(text).join(' · ')+'</p>':''}
    <div class="cards">
      <article><h3>Architecture</h3><dl class="pairs">${architecture}</dl>${lead('architecture')}
        <p class="local"><a href="current/ARCHITECTURE.md">Architecture notes</a><a href="../intelligence/dependency-map.json">Dependency map</a></p></article>
      <article><h3>Design system</h3><dl class="pairs">${system}${metricRow('Reuse candidates',stats.components.reuseCandidates)}</dl>${lead('system')}
        <p class="local"><a href="current/DESIGN.md">Design notes</a>${s?'<a href="../design-system/catalog.json">System catalog</a>':''}</p></article>
    </div>
    ${paths(data)}
    <div class="line"><h3>Storybook</h3><p>${text(b.storybook.state)} · ${qty(c.stories,'source story','source stories')} ·
      ${qty(b.storybook.unlinkedComponents.length,'component')} without an observed link. Inventory alone cannot establish a current build or passing interaction tests.</p>
      <p class="local"><a href="../storybook/coverage.json">Story coverage</a><a href="../storybook/gaps.json">Story gaps</a></p></div>
  </section>`
}

function reviewPanel(data:ProductReport) {
  const {review:r,baseline:b,learning:l}=data
  const gaps=[...new Set([...data.gaps,...b.limits,...(b.workflow?.limits??[])])]
  const scope=b.coverageDetail
  return `<section aria-labelledby="review-title" id="review"><div class="eyebrow">Confidence and limits</div>
    <h2 id="review-title">Independent review</h2>
    <div class="cards"><article><h3>Review scope · ${text(r.state)}</h3>
      <p>${qty(r.files,'file')} across ${qty(r.areas,'area')} in the sample. A review covers only its assigned cases and revision.</p>
      ${r.roles.length?'<dl class="pairs">'+r.roles.map(role=>datum(text(role.role),text(role.state))).join('')+'</dl>':'<p>No role results recorded.</p>'}
      ${r.id?'<p class="fine">Review ID · '+code(r.id)+'</p>':''}</article>
      <article><h3>What the scan covered</h3>
      <p>${scope?qty(scope.scannedFiles,'file')+' indexed from '+number(scope.eligibleFiles)+' eligible · '+number(scope.skippedFiles)+' omitted. '+
        (scope.enumerationComplete?'':'Directory enumeration is incomplete. '):qty(b.counts.files,'source file')+' indexed. '}
        Backend behavior and runtime outcomes require separate checks.</p>
        <dl class="pairs">${datum('Static findings',number(b.counts.findings))}${datum('Observed patterns',number(l.patterns))}${datum('Recurring',number(l.recurrent))}
        ${datum('Knowledge conflicts',number(l.conflicts))}${datum('Active lessons',number(l.active))}</dl>
        <p class="local"><a href="../audits/coverage.json">Coverage ledger</a><a href="baseline.html">Static baseline</a></p>
      </article></div>
      ${gaps.length?'<details class="limits"><summary>'+qty(gaps.length,'reported limitation')+'</summary>'+list(gaps)+'</details>':''}
    </section>`
}

const script=String.raw`
(function(){
  const byId=id=>document.getElementById(id)
  const rows=Array.from(document.querySelectorAll('.area'))
  if(!rows.length) return
  const input=byId('search')
  const buttons=Array.from(document.querySelectorAll('[data-filter]'))
  const normalize=str=>str.normalize('NFKC').toLowerCase()
  const index=rows.map(row=>normalize(row.textContent))
  let mode='all'
  function refresh(){
    const terms=normalize(input.value.trim()).split(/\s+/)
    let count=0
    rows.forEach((row,i)=>{
      const match=mode==='all'||row.dataset.progress===mode||row.dataset.evidence===mode
      row.hidden=!match||!terms.every(term=>index[i].includes(term))
      if(!row.hidden) count++
    })
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===mode)))
    byId('count').textContent=count+' of '+rows.length+' areas shown'
    byId('none').hidden=count!==0
  }
  function reset(){
    input.value=''
    mode='all'
    refresh()
  }
  input.addEventListener('input',refresh)
  buttons.forEach(b=>b.addEventListener('click',()=>{ mode=b.dataset.filter;refresh() }))
  byId('reset').addEventListener('click',()=>{reset();input.focus()})
  function reveal(hash){
    if(!/^#area-\d+$/.test(hash)) return
    const row=byId(hash.slice(1))
    if(!row) return
    if(row.hidden) reset()
    row.open=true
    row.querySelector('summary').focus()
    row.scrollIntoView({block:'start'})
  }
  document.querySelectorAll('.jump').forEach(a=>a.addEventListener('click',()=>reveal(a.hash)))
  window.addEventListener('hashchange',()=>reveal(location.hash))
  let saved=[]
  window.addEventListener('beforeprint',()=>{
    if(saved.length) return
    saved=Array.from(document.querySelectorAll('details'),d=>[d,d.open,d.hidden])
    saved.forEach(([d])=>{d.open=true;d.hidden=false})
  })
  window.addEventListener('afterprint',()=>{
    saved.forEach(([d,open,hidden])=>{d.open=open;d.hidden=hidden})
    saved=[]
  })
  refresh()
  byId('filters').hidden=false
  reveal(location.hash)
})()
`

function survey(data:ProductReport) {
  const {areas,survey:s}=data
  const count=areas.length
  const button=(mode:string,label:string,n:number)=>'<button data-filter="'+mode+'" aria-pressed="'+(mode==='all')+'">'+label+' '+number(n)+'</button>'
  return `<section id="survey" aria-labelledby="survey-title"><div class="eyebrow">Task evidence</div><h2 id="survey-title">Explore the product by area</h2>
    <p class="lead">${qty(s['source-checked'],'area')} with a current source account · ${number(s.pending)} pending · ${number(s.unresolved)} unresolved · ${number(s.stale)} stale · ${number(s.invalid)} invalid.</p>
    <p class="fine">Source checks validate the account and its citations. They cannot establish that a test passed or the assessment is correct.</p>
    ${count?`<noscript><p>Open any area below to read its evidence. Enable JavaScript for local search and filters.</p></noscript>
    <div id="filters" hidden>
      <label for="search">Search tasks, risks, tests and file paths</label>
      <input id="search" type="search" autocomplete="off" placeholder="Search this survey">
      <div class="tabs" role="group" aria-label="Filter areas">
        ${button('all','All',count)}${button('checked','Source checked',s['source-checked'])}
        ${button('open','Needs work',count-s['source-checked'])}${button('gap','Test gaps',areas.filter(hasGap).length)}
      </div><div class="row"><span role="status" id="count"></span><button id="reset">Reset filters</button></div>
    </div><p class="empty" id="none" hidden>No areas match. Clear the search or try another filter.</p>
    <div id="accounts">${areas.map(areaRow).join('')}</div>`:
      '<p class="empty">No production areas were identified. Check the application root, coverage limits and source support before drawing conclusions.</p>'}
  </section>`
}

const styles=`
:root {
  --ink:#19372f;--muted:#486358;--accent:#12654f;--line:#d2dfd6;--deep:#103e33;
  --mint:#e2f3e7;--sand:#fff1d8;--rust:#814115;--card:#fff;--paper:#f5f7f2;
  --mono:ui-monospace,SFMono-Regular,Consolas,monospace;
  color:var(--ink);background:var(--paper);font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif
}
*{box-sizing:border-box;min-width:0}
[hidden]{display:none!important}
body,h1,h2,h3,dd,dl,p{margin:0}
body{overflow-wrap:anywhere}
header,main,footer{max-width:1160px;margin:auto;padding-inline:clamp(16px,4vw,40px)}
header,.brand,nav,.row,.tabs,.eyebrow,summary,.local,.refs,.badge,footer{display:flex;align-items:center;flex-wrap:wrap;gap:10px}
header,.row,footer{justify-content:space-between}
header{min-height:80px;padding-block:14px}
nav{gap:20px}
nav a{display:inline-flex;align-items:center;min-height:42px;text-decoration:none;font-size:.9rem}
a{color:var(--accent);text-underline-offset:4px;font-weight:620;text-decoration-thickness:1px}
a:hover{text-decoration:underline;text-decoration-thickness:2px}
:focus-visible{outline:3px solid #ab4f12;outline-offset:4px}
:target{scroll-margin-block-start:16px}
.skip{position:absolute;transform:translateY(-200%);background:#fff;padding:12px}
.skip:focus{transform:translateY(5px)}
.brand{font-weight:740;letter-spacing:-.035em;font-size:1.16rem}
.brand::before{content:"";display:block;width:14px;height:14px;border:5px solid var(--accent);border-right-color:#92d99f;border-radius:50% 50% 50% 3px}
.brand small{border-left:1px solid #9fb4a8;padding-left:10px;font:13px var(--mono);letter-spacing:0}
.hero{padding:clamp(24px,4.5vw,50px);background:var(--deep);border-radius:24px;color:white}
.eyebrow{font:650 .76rem/1.45 var(--mono);letter-spacing:.085em;text-transform:uppercase;color:var(--accent)}
.hero .eyebrow{color:#ade6bd}
.headline{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:26px}
h1{font-size:clamp(2.3rem,5.5vw,4.45rem);font-weight:630;letter-spacing:-.055em;line-height:1.1;margin-block:14px}
.hero p{color:#e2f1e9;max-width:660px;font-size:1.08rem}
.ring{width:164px;aspect-ratio:1;position:relative;display:grid;place-content:center;text-align:center;color:#d2f7aa}
.ring svg{position:absolute;width:100%;height:100%;transform:rotate(-90deg)}
.ring strong{font-size:2.25rem;letter-spacing:-.045em;font-weight:650;line-height:1.13}
.ring small{font-size:.78rem;color:#e2f1e9}
.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:22px;border-top:1px solid #407063;margin-top:30px;padding-top:26px}
.metrics div{display:flex;flex-direction:column-reverse;justify-content:end;gap:4px}
.metrics dd{font-size:clamp(1.4rem,3vw,2.08rem);font-weight:620;line-height:1.15;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.metrics dt{font-size:.89rem;line-height:1.4;color:#cae6da}
.notice{background:var(--sand);color:#683913;border-left:4px solid #b36625;border-radius:4px 12px 12px 4px;margin-top:18px;padding:16px 20px;font-size:.95rem}
.notice a{color:inherit}.notice.recorded{background:var(--mint);color:#1a5039;border-color:var(--accent)}
section{margin-top:48px}
h2{margin:8px 0 12px;font-size:clamp(1.65rem,3.3vw,2.16rem);font-weight:660;line-height:1.16;letter-spacing:-.045em}
h3{font-size:1.25rem;line-height:1.3;margin:13px 0 11px;letter-spacing:-.028em;font-weight:650}
h3:first-child{margin-top:0}
.lead{max-width:840px;color:var(--muted)}
.fine,.meta,footer,#count{font-size:.89rem;color:var(--muted)}
.fine{margin-top:12px}
.cards{display:flex;flex-wrap:wrap;gap:16px;margin-top:20px}
article,.area,.limits,.line{background:var(--card);border:1px solid var(--line);border-radius:16px}
article,.line{padding:clamp(18px,2.5vw,26px);font-size:.96rem}
article{flex:1 1 285px;display:flex;flex-direction:column;align-items:stretch}
article .eyebrow{display:block}.ordinal{display:inline-block;padding:4px 7px;margin:0 7px 5px 0;color:var(--deep);background:var(--mint);border-radius:5px}
article p+p{margin-top:12px}
.note{margin-top:15px}
.note b,.test b{display:block;font-size:.88rem;color:var(--accent);margin-bottom:2px}
article .note{padding:14px;background:#f2f7f3;border-radius:10px;color:#294e41}
article .note:last-child{margin-top:auto}
.jump{margin-top:auto;padding-top:18px;display:block}
.jump span{margin-left:4px}
#structure .row{margin-top:26px;margin-bottom:8px}
#structure .row h3{margin:0}
.pairs{margin-top:8px}
.pairs div{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;padding-block:9px;border-bottom:1px solid var(--line);font-size:.94rem}
.pairs dd{text-align:right;font-weight:650;max-width:15rem;font-variant-numeric:tabular-nums}
.pairs div:last-child{border-bottom:0}
.trace .pairs div{grid-template-columns:minmax(80px,25%) minmax(0,1fr)}
.trace .pairs dd{font-weight:520;text-align:left;max-width:none}
.trace .pairs dt{color:var(--muted)}
.trace summary{color:var(--accent);padding-inline:0;margin-top:5px;border-top:1px solid var(--line)}
.line{margin-top:22px}
.local{font-size:.88rem;gap:8px 21px;padding-top:18px}
article .local{margin-top:auto}
.local a{min-height:30px;display:inline-flex;align-items:center}
code{font:500 .84rem/1.5 var(--mono);color:#235845;white-space:normal}
.note code{display:inline-block;max-width:100%;margin-top:6px}
.refs{gap:6px 12px;margin-top:13px}
.refs code,.test code{max-width:100%;display:inline-block;background:#edf4ee;border-radius:5px;padding:3px 6px}
.test{margin-top:16px;padding-top:13px;border-top:1px solid var(--line)}
.test p{margin-top:6px}
#filters{margin-block:24px 12px}
label{font-weight:630;font-size:.95rem;display:block}
button,input{color:var(--ink);background:white;border:1px solid #7d978b;border-radius:10px;padding:9px 14px;font:inherit;min-height:44px}
input{display:block;width:100%;margin-top:7px;padding:12px 14px}
input::placeholder{color:#5e716a}
.tabs{margin-top:12px;gap:8px}
button{font-size:.89rem;font-weight:620;cursor:pointer}
button:hover{border-color:var(--accent);background:var(--mint)}
button[aria-pressed=true]{color:white;background:var(--deep);border-color:var(--deep)}
#filters .row{margin-top:9px}
#reset{border:0;background:transparent;text-decoration:underline;text-underline-offset:4px;color:var(--accent);padding-inline:6px}
.empty{padding:18px 20px;margin-top:18px;color:var(--muted);border-radius:12px;border:1px dashed #839e8e}
#accounts{margin-top:14px}
details{scroll-margin-top:14px}
.area,.limits{margin-block:8px;border-radius:13px}
summary{display:flex;flex-wrap:nowrap;gap:14px;justify-content:space-between;cursor:pointer;padding:17px 20px;list-style:none;font-weight:620}
summary::-webkit-details-marker{display:none}
summary:after{content:"+";font:1.45rem/1 var(--mono);color:var(--accent)}
details[open]>summary:after{content:"−"}
details[open]>summary{border-bottom:1px solid var(--line)}
summary:focus-visible{border-radius:11px}
.area>summary:hover{background:#f3f8f4;border-radius:11px}
.summary-text{flex:1}
.summary-text small{display:block;font:500 .8rem/1.45 var(--mono);color:var(--muted);margin-bottom:4px}
.summary-text strong{font-size:1.02rem;font-weight:620;letter-spacing:-.013em}
.tag{display:inline-block;border-radius:7px;background:var(--sand);color:var(--rust);font-size:.78rem;padding:5px 8px;line-height:1.4}
.tag.checked{color:#14523e;background:var(--mint)}
.area[data-evidence=gap] .tag{color:var(--rust);background:var(--sand)}
.area .body{padding:20px 22px 23px;max-width:940px}
ul{padding-left:22px}
li+li{margin-top:6px}
.limits{margin-top:20px}
.limits ul{padding:0 26px 0 40px}
footer{margin-top:42px;margin-bottom:42px;border-top:1px solid var(--line);padding-top:24px}
footer p{max-width:820px}footer small{display:block;margin-top:5px}
@media(max-width:760px){
  header{gap:6px;padding-block:14px 6px}
  nav{gap:16px;font-size:.85rem}
  .hero{border-radius:18px}
  .headline{grid-template-columns:minmax(0,1fr)}
  .ring{display:none}
  .hero p{font-size:1rem}
  .metrics{grid-template-columns:1fr 1fr;margin-top:21px;padding-top:22px;gap:18px 14px}
  .metrics dt{font-size:.82rem}
  section{margin-top:36px}
  .cards{gap:12px}
  .cards article{flex-basis:100%}
  .pairs dd{max-width:11rem}
  .area>summary{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:7px 12px;padding:14px 15px}
  .area>summary:after{grid-column:2;grid-row:1 / span 2}
  .tag{justify-self:start;font-size:.74rem}
  .area .body{padding:15px}
  .tabs button{font-size:.8rem;padding-inline:9px}
  .summary-text strong{font-size:1rem}
  .refs code,code{font-size:.78rem}
}
@media(max-width:385px){
  .tabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
  .trace .pairs div{grid-template-columns:minmax(0,1fr);gap:5px}
  .notice{padding:14px 15px}
}
@media print{
  body,.hero,article,.line{background:white;color:black}
  .hero{padding:0}
  header{min-height:0}
  .hero p,.hero .eyebrow,.metrics dt,.metrics dd{color:black}
  .hero h1{font-size:2.3rem}
  .headline{display:block}
  .cards{display:block}
  article,details{break-inside:avoid;margin-block:12px}
  section{margin-top:22px}
  nav,#filters,#none,.jump,summary:after,.ring,.skip{display:none!important}
  details.area[hidden],details::details-content{display:block!important;content-visibility:visible!important}
  details .body{display:block!important}
}
`

export function renderProductReport(data:ProductReport):string {
  const {baseline:b,review:r,survey:s}=data
  const checked=s['source-checked']
  const percent=s.total>0?Math.max(0,Math.min(100,Math.floor(100*checked/s.total))):0
  const indexed=b.coverageDetail?number(b.coverageDetail.scannedFiles)+' / '+number(b.coverageDetail.eligibleFiles):number(b.counts.files)
  const checkedLabel=number(checked)+' / '+number(s.total)
  const testCount=data.areas.filter(a=>a.state==='source-checked' && a.test).length
  const statement=data.investigation==='unsupported'||!s.total?
    'No supported product survey is available for this checkout. Review coverage and check the application manually.':
    checked<s.total?
      'The source survey is partial. '+qty(s.total-checked,'area')+' still '+(s.total-checked===1?'needs':'need')+' investigation.':
    data.investigation!=='complete'?
      'The source survey is partial. Every identified area has an account, but coverage limits remain.':
      'Every identified area has a current source account. Follow the evidence from an action to its consequences and remaining risks.'
  const reviewed=r.state==='verified'
  const policy="default-src 'none'; style-src "+hash(styles)+"; script-src "+hash(script)+"; base-uri 'none'; form-action 'none'; object-src 'none'"
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${text(data.product)} · Product report · Design Loop</title>
<style>${styles}</style></head>
<body id="top">
<a class="skip" href="#main">Skip to product report</a>
<header><div class="brand">Design Loop <small>${text(data.engine)}</small></div>
<nav aria-label="Product report"><a href="#survey">Areas</a><a href="#structure">Architecture</a><a href="#review">Review</a></nav></header>
<main id="main">
  <div class="hero">
    <div class="headline">
      <div><div class="eyebrow">Product field report</div><h1>${text(data.product)||'Application'}</h1>
        <p>${statement}</p></div>
      ${s.total?`<div class="ring" aria-hidden="true">
        <svg viewBox="0 0 100 100" fill="none" stroke-width="6">
          <circle cx="50" cy="50" r="46" stroke="#356858"></circle>
          <circle cx="50" cy="50" r="46" stroke="#c9f6a2" pathLength="100" stroke-dasharray="${number(percent)} 100"></circle>
        </svg>
        <strong>${number(percent)}%</strong><small>Areas checked</small>
      </div>`:''}
    </div>
    <dl class="metrics">${metric(indexed,'Files indexed')}${metric(checkedLabel,'Areas source-checked')}${metric(number(testCount),'Areas citing a test')}${metric(number(b.workflow?.stats.traces??0),'Workflow entries')}</dl>
  </div>
  <div class="notice${reviewed?' recorded':''}"><strong>Independent review · ${text(r.state)}.</strong>
    ${reviewed?'The receipt applies only to the reviewed sample.':'Independent sign-off remains open.'}
    The source survey does not certify runtime behavior. <a href="#review">See review limits</a></div>
  ${productDecisions(data.partner)}
  ${priorities(data.areas,b.findings)}
  ${survey(data)}
  ${structure(data)}
  ${reviewPanel(data)}
</main>
<footer><p>Offline snapshot · Links to local records require the original checkout. Check status before relying on an older report.
  <small>Baseline · ${code(data.digest)}</small></p><a href="#top">Back to top ↑</a></footer>
<script>${script}</script>
</body></html>\n`
}
