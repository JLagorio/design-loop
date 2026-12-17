// Exercise the artifact an installed host actually receives. No npm install or API key.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = fileURLToPath(new URL('../',import.meta.url))
const dir = mkdtempSync(join(tmpdir(),'design-loop-evaluation-'))
const app = join(dir,'inventory')
const engine = join(dir,'engine.mjs')
const tests = []
const put = (path, data) => writeFileSync(join(app,path), data)
function execute(status,...args) {
  const result = spawnSync(process.execPath,[engine,...args,'--json','--root',app],{cwd:dir,encoding:'utf8',timeout:15000})
  assert.equal(result.status,status, args.join(' ')+' '+result.stderr.slice(-1200)+' '+result.stdout.slice(-800))
  return JSON.parse(result.stdout)
}
const test = (name,fn) => { fn(); tests.push(name); console.log('PASS · '+name) }

try {
  mkdirSync(app)
  copyFileSync(join(repo,'skills/design-loop/scripts/engine.mjs'),engine)
  const style = ':root{--tray:#212126} .tray{color:var(--tray);background:#fff}'
  put('theme.css',style)
  put('Tray.tsx',`import './theme.css'
    throw Error('Product code must never be executed during discovery')
    export const Tray = () => <button className="tray">Recount stock</button>`)
  put('Stock.tsx',`import {Tray as Counter} from './Tray'
    export default function Stock() {return <main><Counter/></main>}`)
  put('Tray.stories.tsx',`import {Tray} from './Tray'
    export default {component:Tray}
    export const Recount = {}
    export const Empty = {args:{count:0}}`)
  put('Unrelated.tsx','export const Guide = () => <p>Independent module</p>')
  test('standalone graph and two story links', () => {
    const first = execute(0,'check')
    assert.equal(first.counts.stories,2)
    assert.equal(first.edges.filter(e=>e.kind==='covers').length,2)
    assert.equal(first.gate.ok,true)
    assert.deepEqual(first,execute(0,'scan'))
    assert.equal(readdirSync(app).length,5)
  })
  test('dependency query excludes unrelated modules', () => {
    const {affected} = execute(0,'impact','Tray.tsx')
    assert.ok(affected.includes('Stock.tsx') && affected.includes('Tray.stories.tsx'))
    assert.ok(!affected.includes('Unrelated.tsx'))
  })
  test('saved baseline and introduced contrast regression', () => {
    const {saved} = execute(0,'scan','--write')
    assert.equal(saved.run,1)
    assert.match(readFileSync(join(app,saved.report),'utf8'), /Tray.tsx/)
    put('theme.css',style.replace('#212126','#eee'))
    const diff = execute(0,'drift')
    assert.equal(diff.sourceChanged,true)
    assert.equal(diff.tokens.added.length,1)
    assert.ok(diff.findings.added.some(([rule])=>rule==='design.contrast'))
    assert.equal(execute(1,'check').gate.ok,false)
  })
  test('restoring the original removes drift without advancing history', () => {
    put('theme.css',style)
    const diff = execute(0,'drift')
    assert.equal(diff.sourceChanged,false)
    for (const key of ['nodes','tokens','edges','findings']) assert.deepEqual(diff[key],{added:[],removed:[]})
    assert.equal(execute(0,'history').runs.length,1)
  })
  test('proposed memory held without independent receipts', () => {
    for (const name of ['queue','blind'])
      copyFileSync(join(repo,'packages/learning/fixtures',name+'.json'),join(app,name+'.json'))
    const report = execute(0,'learn','--input','queue.json','--write')
    assert.equal(report.candidates[0].status,'blocked')
    assert.deepEqual(report.written,[])
    assert.deepEqual(execute(0,'recall').matches,[])
  })
  test('masked ballots and recovery guardrail', () => {
    assert.doesNotMatch(JSON.stringify(execute(0,'blind','--input','blind.json')), /baseline|candidate|ballots/)
    const result = execute(0,'blind','--input','blind.json','--reveal')
    assert.deepEqual([result.wins,result.losses,result.guardrailRegressions.length],[1,1,1])
  })
  test('review stays pending until two independent reviewers return evidence', () => {
    const reviewers = {product:'second',engineering:'third'}
    put('review.json',JSON.stringify({version:1, id:'count-stock',task:'inventory',kind:'audit',author:'first',
      goal:'Check stock before recounting',files:['Tray.tsx'],cases:[{id:'initial',expected:'Show recount control'}],
      roles:Object.keys(reviewers),reviewers,attempt:0}))
    const report = execute(1,'review','--input','review.json','--write')
    assert.equal(report.state,'pending',JSON.stringify(report.issues))
    assert.equal(execute(0,'status').reviews.length,0)
  })
  test('two-note onboarding discovers a hand-built button and can resume', () => {
    put('.design-loop/PRODUCT.md','An existing user goal')
    put('.design-loop/DESIGN.md','Leave the design intact')
    mkdirSync(join(app,'ui'))
    put('ui/Button.tsx','export const Button = p => <button {...p}/>')
    put('Count.tsx',`import {Button} from './ui/Button'
      export function Count(){return <><Button>Cancel</Button><button className="rounded px-4 py-2">Count</button></>}`)
    const dry = execute(0,'init','--read-only')
    assert.equal(dry.saved,null)
    assert.ok(dry.findings.some(f=>f.rule==='shared-control-bypass' && f.file==='Count.tsx'))
    const result = execute(0,'init')
    assert.equal(dry.digest,result.digest)
    assert.match(readFileSync(join(app,result.saved.report),'utf8'),/Frontend baseline/)
    assert.equal(execute(0,'init').saved.reused,true)
    assert.equal(readFileSync(join(app,'.design-loop/DESIGN.md'),'utf8'),'Leave the design intact')
    assert.equal(execute(0,'status').baseline.state,'current')
    put('Cargo.toml','[package]\nname = "desktop"')
    assert.equal(execute(0,'status').baseline.state,'stale')
  })
  test('product questions survive restart and the technical review cannot stand in for strategy',()=>{
    const {partner:initial}=execute(0,'init')
    const {revision,head,questions}=execute(0,'partner')
    assert.equal(revision,initial.revision)
    assert.equal(head,null)
    const question=questions[0].id
    const event={kind:'answer',question,answer:'Warehouse manager',source:'owner',evidence:[]}
    put('.design-loop/response.json',JSON.stringify({revision,head,event}))
    assert.equal(execute(0,'partner','--input','.design-loop/response.json').preview,true)
    assert.equal(execute(0,'partner').head,null)
    assert.equal(execute(0,'partner','--input','.design-loop/response.json','--write').written,true)
    const next=execute(0,'init').partner
    assert.equal(next.strategy[question].value,event.answer)
    assert.ok(!next.questions.some(q=>q.id===question))
    const {partner,ok}=execute(1,'finish','--require-complete')
    assert.equal(ok,false)
    assert.equal(partner.review.complete,false)
    assert.equal(partner.review.assignments.length,4)
  })
  console.log(tests.length+' deterministic application scenarios passed. All inputs are synthetic.')
} finally { rmSync(dir,{recursive:true,force:true}) }
