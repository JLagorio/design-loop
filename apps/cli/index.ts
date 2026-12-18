import {partner,partnerSummary} from '../../packages/partner/index.js'
import {decisionsCommand} from '../../packages/partner/decisions.js'
import {buildTrial} from '../../packages/partner/trial.js'
import {finish} from '../../packages/init/finish.js'
import {doctor} from '../../packages/core/doctor.js'
import {reconcile} from '../../packages/learning/reconciliation.js'
import { parseArgs } from 'node:util'
import pkg from '../../package.json' with {type:'json'}
import { initialize, describe, initStatus, dispatchInit } from '../../packages/init/index.js'
import { managedCoverage, surveyStatus } from '../../packages/init/survey.js'
import { serve } from '../mcp/index.js'
import { dependencies, query, scanProduct, type Snapshot } from '../../packages/core/index.js'
import { productRoot, policy } from '../../packages/core/config.js'
import { auditDesign } from '../../packages/design/index.js'
import { history, drift, save } from '../../packages/store/index.js'
import { peers, describePeers } from '../../packages/frontend/peers.js'
import { storybook } from '../../packages/storybook/index.js'
import { inspect } from '../../packages/browser/index.js'
import { workflow } from '../../packages/workflows/index.js'
import { coordinate } from '../../packages/reviews/index.js'
import { learn, blind } from '../../packages/learning/index.js'
import { Records } from '../../skills/design-loop/scripts/records.mjs'

const help = `Design Loop ${pkg.version}   ·   node engine.mjs COMMAND [--root DIR] [--json]

  init [--read-only]          Map the full application. Save notes, registries, coverage, backlog and an offline report.
  partner [--next N] [--input FILE | --target ID] [--write]
    Inspect product priorities, record a decision or produce an interactive trial.
  decisions [--query TERM,TERM] [--target FILE] [--context TERM,TERM] [--input FILE] [--write]
    List, evaluate (Reuse/Challenge/Revisit) or record rationale-first decisions.
  trial [--input FILE] [--out FILE] [--storybook DIR] [--write]
    Generate a 4-layout, project-token-aware, shared-state messy-data interactive trial.
  changes                     Inspect the last change and affected consumers and tests.
  finish [--write] [--require-complete]    Check the product investigation and optionally save the report.
  doctor [--self-test]        Check local setup and optionally exercise a disposable product.
  survey [--next N]           Check product notes against current areas and source citations.
  audit                       Run the same analysis without writing.
  init-review --author ID --engineering ID --design ID    Prepare independent review packets.
  scan [--write]              Map sources, stories and design signals. Save a local snapshot on request.
  check                       Fail on incomplete static coverage or configured findings.
  design                      Inspect tokens, scales and design findings.
  peers --target FILE         Compare nearby interactions, repeated controls and CSS across the package.
  impact FILE_OR_NODE         Find reverse dependencies.
  history | drift             List local snapshots or compare current sources with the last save.
  storybook --setup [--write | --input FILE] [--compile] [--require-complete]
    Prepare the whole gallery, dispatch work and track outstanding decisions. Only --compile executes project code.
  storybook [--target FILE#COMPONENT] [--stage | --write | --compile | --build DIR]
    [--ids ID,ID] [--widths 375,1280] [--axe] [--capture NEW_DIR]
    Stage a proposal or create a new story. Only --compile executes trusted project code.
  browser [--build DIR]       Inspect an approved Storybook build or --html PAGE within a build.
    [--ids ID,ID] [--widths 375,1280] [--axe] [--timeout-ms 15000]
    [--capture NEW_DIR] [--baseline DIR] [--keyboard] [--journey FILE]
  workflow [--task ID | --input FILE [--write]]  Resume a task or apply one guarded event.
  review [--input FILE] [--write]    Dispatch packets or validate independent results.
  reconcile [--input FILE] [--write]   Recheck recurring patterns, conflicts and evidence.
  learn  [--input FILE] [--write]    Assess corrections and optionally propose a lesson.
  blind --input FILE [--reveal]      Prepare a masked comparison or score returned ballots.
  status | recall [TERM...]          Recheck current decisions and adopted lessons.
  mcp --root DIR                     Serve read-only project tools over stdio.

Paths other than --root are relative to the selected product. No install or project build is performed.`

const flags:Record<string,string[]> = {
  partner:['input','write','target','next'], decisions:['query','target','context','input','write'], trial:['input','out','storybook','write'], finish:['write','require-complete'], doctor:['self-test'], init:['read-only'], audit:[], survey:['next'], changes:[], 'init-review':['author','engineering','design'],
  scan:['write'], check:[], design:[], impact:['target'], peers:['target'], history:[], drift:[],
  storybook:['setup','input','require-complete','target','stage','write','compile','build','ids','widths','capture','axe'],
  browser:['keyboard','journey','build','ids','widths','timeout-ms','axe','capture','baseline','html'],
  workflow:['task','input','write'],review:['input','write'], reconcile:['input','write'], learn:['input','write'], blind:['input','reveal'], status:[], recall:[], mcp:[]
}
const str = {type:'string'} as const
const bool = {type:'boolean'} as const
const options = {setup:bool,'require-complete':bool,'self-test':bool,'read-only':bool,author:str,engineering:str,design:str,root:str,json:bool,write:bool,target:str,build:str,ids:str,widths:str,'timeout-ms':str,axe:bool,
  next:str,task:str,stage:bool,compile:bool,keyboard:bool,journey:str,capture:str,baseline:str,html:str,input:str,reveal:bool,
  query:str,context:str,out:str,storybook:str}

function parse(args:string[]) {
  const {values,positionals,tokens} = parseArgs({args,options,allowPositionals:true,tokens:true})
  const [op,...rest] = positionals
  if (!Object.hasOwn(flags,op)) throw Error('Unknown command. Use --help.')
  const allowed = ['root',...(op === 'mcp' ? [] : ['json']),...flags[op]]
  const seen = new Set<string>()
  for (const token of tokens) {
    if (token.kind !== 'option') continue
    if (!allowed.includes(token.name) || seen.has(token.name) || token.value?.trim() === '')
      throw Error('Invalid or repeated option --' + token.name)
    seen.add(token.name)
  }
  if (op === 'impact') {
    if (rest.length + Number(!!values.target) !== 1) throw Error('Select a file or node for impact')
  } else if (op !== 'recall' && rest.length) throw Error('Unexpected argument')
  if (op === 'mcp' && !values.root) throw Error('Select one product with --root')
  return {op,rest,values,root:productRoot(values.root ?? process.cwd())}
}

function summary(data: Snapshot) {
  const c = data.counts
  return [
    'Design Loop  ·  ' + c.files + ' sources  ·  ' + c.components + ' components  ·  ' +
      c.stories + ' stories  ·  ' + c.tokens + ' tokens  ·  ' + c.edges + ' edges',
    'Source batches · ' + (data.coverageDetail?.batches?.length ?? 0),
    'Static check ' + (data.gate.ok ? 'passed' : 'blocked') + '  ·  ' + c.findings +
      ' findings  ·  threshold ' + data.gate.failOn,
    ...data.gate.reasons, ...data.limits.slice(0,10),
    ...data.findings.slice(0,12).map(f => f.file + ':' + f.line + '  ' + f.rule + '  ' + f.message),
    'Source ' + data.sourceDigest.slice(0,16) + '  ·  Use --json for all evidence.'
  ].join('\n')
}

async function run() {
  const args = process.argv.slice(2)
  if (!args.length || args.includes('--help')) return console.log(help)
  if (args.length===1 && args[0]==='--version') return console.log(pkg.version)
  const {op,rest,values:v,root} = parse(args)
  function output(data:unknown, label?:string) {
    if (!v.json && label) console.log(label.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g,''))
    else console.log(JSON.stringify(data,null,v.json ? 0 : 2))
  }
  switch(op) {
    case 'peers': {
      if (!v.target) throw Error('Select a production source with --target FILE.')
      const result=peers(root,v.target)
      return output(result,describePeers(result))
    }
    case 'partner': return output(await partner(root,v))
    case 'decisions': return output(decisionsCommand(root,{input:v.input,write:v.write,query:v.query,target:v.target,context:v.context}))
    case 'trial': return output(buildTrial(root,{input:v.input,out:v.out,storybook:v.storybook,write:v.write}))
    case 'finish': {
      const result=await finish(root,{write:v.write})
      if (v['require-complete'] && !result.ok) process.exitCode=1
      return output(result)
    }
    case 'doctor': {
      const result=await doctor(root,{selfTest:v['self-test']})
      if (!result.ok) process.exitCode=1
      return output(result)
    }
    case 'init':
    case 'audit': {
      const data = await initialize(root,op === 'audit' || v['read-only'],v.json ? undefined : (batch,count)=>{
        if (batch.index===1 || batch.index%10===0) console.error('Indexed '+count+' files through batch '+batch.index+'. Analysis continues.')
      })
      const brief=partnerSummary(root,data)
      const lines=[describe(data),'Product discovery · '+brief.counts.open+' opportunities · '+brief.counts.questions+' open questions']
      if(brief.questions[0]) lines.push(brief.questions[0].prompt,brief.questions[0].why)
      if(brief.priorities[0]) lines.push('Investigate · '+brief.priorities[0].title)
      lines.push('Use partner for the evidence, choices and independent critique.')
      return output({...data,partner:brief},lines.join('\n'))
    }
    case 'init-review': {
      const result = await dispatchInit(root,v.author,v.engineering,v.design)
      if (!result.ok) process.exitCode = 1
      return output(result)
    }
    case 'mcp': return serve(root,(name,args) => query(root,name,args))
    case 'history': return output(await history(root))
    case 'drift': return output(await drift(root,scanProduct(root)))
    case 'scan':
    case 'check': {
      const data = scanProduct(root)
      if (op === 'check' && !data.gate.ok) process.exitCode = 1
      if (!v.write) return output(data,summary(data))
      const saved = await save(root,data)
      return output({...data,saved},summary(data)+'\nSaved '+saved.report)
    }
    case 'design': return output(auditDesign(root,policy(root)))
    case 'impact': return output(dependencies(root,v.target ?? rest[0]))
    case 'changes': {
      const status=await initStatus(root)
      if (status.state!=='current' || !('digest' in status)) throw Error('Run init on current sources first.')
      const ledger=await managedCoverage(root)
      if (!ledger?.delta || ledger.digest!==status.digest) throw Error('Current change ledger unavailable.')
      return output({digest:status.digest,...ledger.delta})
    }
    case 'survey': {
      const result=await surveyStatus(root)
      if (v.next===undefined) return output(result)
      const n=Number(v.next)
      if (!Number.isSafeInteger(n) || n<1) throw Error('Choose a positive number of areas')
      const waiting=result.areas.filter(a=>a.state!=='source-checked' && a.state!=='unresolved')
      return output({...result,areas:waiting.slice(0,n),remaining:result.remaining.length,more:Math.max(0,waiting.length-n)})
    }
    case 'status': {
      const baseline = await initStatus(root)
      return output({...new Records(root).status(),baseline,survey:await surveyStatus(root,baseline)})
    }
    case 'recall': return output(new Records(root).recall(rest))
    case 'workflow': {
      const result=workflow(root,{input:v.input,write:v.write,task:v.task})
      if (!result.ok) process.exitCode=1
      return output(result)
    }
    case 'review': {
      const result = coordinate(root,{input:v.input,write:v.write})
      if (!result.ok) process.exitCode = 1
      return output(result)
    }
    case 'reconcile': return output(await reconcile(root,{input:v.input,write:v.write}))
    case 'learn': return output(learn(root,{input:v.input,write:v.write}))
    case 'blind': {
      if (!v.input) throw Error('Provide comparison data with --input')
      return output(blind(root,{input:v.input,reveal:v.reveal}))
    }
    case 'storybook': {
      const widths=v.widths?.split(',').map(Number)
      if (widths && widths.length>12) throw Error('Select at most 12 widths per run')
      const result=await storybook(root,{setup:v.setup,input:v.input,requireComplete:v['require-complete'],target:v.target,stage:v.stage,write:v.write,compile:v.compile,
        build:v.build,ids:v.ids?.split(','),axe:v.axe,widths,capture:v.capture})
      if (!result.ok) process.exitCode=1
      if ('setup' in result && !v.json) {
        const {setup,verification}=result
        const c=setup.counts
        const decision=setup.questions.find(item=>item.key!=='scope' && setup.openQuestions.includes(item.key))
        const summary=[
          'Storybook setup · '+(setup.complete?'verified':'partial')+' · '+result.inventory.state,
          c.targets+' targets · '+c.shared+' likely shared · '+c.feature+' feature candidates · '+c.needsManualReview+' need manual review',
          c.withSource+' linked in source · '+c.unlinked+' unlinked · '+c.mapped+' mapped · '+c.excluded+' proposed exclusions · '+c.verified+' verified',
          setup.batches.length+' batches · '+setup.patterns.length+' static signals · '+setup.openQuestions.length+' open decision groups',
          'Matrix · '+setup.path+' · '+(setup.resumed?'resumed':setup.saved?'created':'unsaved'),
          'Independent review · '+setup.review.state+(setup.review.issue?' · '+setup.review.issue.replace(/[\x00-\x1f]/g,' ').slice(0,200):'')+
            (setup.review.matches===false?' · current scope differs from the plan':''),
          ...(typeof verification==='string' ? [] : [verification.stories+' stories built · '+verification.plays+' plays passed across widths']),
          ...(setup.attention.length?[setup.attention.length+' browser findings to inspect',...setup.attention.slice(0,3).map(item=>
            item.rule+' · '+item.ids.slice(0,3).join(', ')+' · '+item.widths.join('/')+'px · '+item.question)]:[]),
          'Next · '+setup.next.slice(0,400),
          ...setup.dispatch.filter(d=>setup.blockers.includes('Independent investigation pending: '+d.role)).map(d=>'Dispatch '+d.role+' · '+d.brief),
          ...(decision?['Investigate · '+decision.check,decision.question]:[]),
          'Use --json for all assignments, questions, source locations, batches and remaining checks.'
        ]
        return output(result,summary.join('\n'))
      }
      return output(result)
    }
    case 'browser': {
      const defaults = policy(root).browser
      const widths = v.widths?.split(',').map(Number) ?? defaults.widths
      if (widths.length>12) throw Error('Select at most 12 widths per run')
      const result = await inspect(root,{widths, build:v.build,ids:v.ids?.split(','),html:v.html,
        axe:v.axe ?? defaults.axe,keyboard:v.keyboard,journey:v.journey,capture:v.capture,baseline:v.baseline,
        timeoutMs:v['timeout-ms'] === undefined ? defaults.timeoutMs : Number(v['timeout-ms'])})
      if (!result.ok) process.exitCode = 1
      return output(result)
    }
  }
}

run().catch(error => {
  const message = error instanceof Error ? error.message : 'Unexpected failure'
  if (process.argv.includes('--json')) console.error(JSON.stringify({error:message}))
  else console.error('Design Loop · '+message.replace(/[\x00-\x1f\x7f]/g,' '))
  process.exitCode = 2
})
