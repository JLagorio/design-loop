import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync,
  rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test, type TestContext } from 'node:test'
import { policy } from '../../packages/core/config.js'
import { scanProduct } from '../../packages/core/index.js'
import { save, history, drift } from '../../packages/store/index.js'

function project(t:TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(),'dl-runtime-')))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const file = (name:string) => join(root,name)
  const write = (name:string,body:string) => writeFileSync(file(name),body)
  const run = (args:string[],input='') => spawnSync(process.execPath,
    [resolve('skills/design-loop/scripts/engine.mjs'),...args],{cwd:root,input,encoding:'utf8',timeout:15000})
  return {root,file,write,run}
}

test('versioned TOML batch settings and thresholds are enforced without interpreting arbitrary settings', t => {
  const {root,file,write} = project(t)
  assert.equal(policy(root).maxFiles,256)
  assert.equal(policy(root).maxBytes,8*1024*1024)
  mkdirSync(file('.design-loop'))
  const config = (body:string) => write('.design-loop/config.toml',body)
  config(readFileSync('examples/config.toml','utf8'))
  assert.deepEqual(policy(root).browser,{widths:[375,768,1280],axe:true,timeoutMs:15000})
  assert.equal(policy(root).maxFiles,256)
  assert.equal(policy(root).maxBytes,8*1024*1024)
  config('version=1\n[analysis]\nmaxFiles=10001\nmaxBytes=268435457')
  assert.equal(policy(root).maxFiles,10001)
  assert.equal(policy(root).maxBytes,268435457)
  for (const body of ['version=2','analysis=2022-01-01','gate=2023-01-03','browser=2021-04-01','run="project"','[browser]\nwidths=[400,400]',
    '[analysis]\nmaxFiles=0','[analysis]\nmaxBytes=0','[analysis]\nmaxBytes=9007199254740992','[gate]\nfailOn="ignore"','[browser]\nwidths=[13.2]']) {
    config('version=1\n'+body)
    assert.throws(()=>policy(root),/config.toml/)
  }
  write('panel.css','.panel:focus{outline:none}')
  config('version=1')
  assert.equal(scanProduct(root).gate.ok,false)
  config('version=1\n[gate]\nfailOn="error"')
  assert.equal(scanProduct(root).gate.ok,true)
  write('Card.tsx','const Broken = <')
  assert.equal(scanProduct(root).gate.ok,false)
  write('Card.tsx','export const Card = () => <article/>')
  const {coverageDetail:initial,...before}=scanProduct(root)
  assert.equal(initial.batches?.length,1)
  assert.equal(before.gate.ok,true)
  config('version=1\n[analysis]\nmaxFiles=1\nmaxBytes=4\n[gate]\nfailOn="error"')
  const {coverageDetail:batched,...after}=scanProduct(root)
  assert.equal(batched.batches?.length,2)
  assert.equal(batched.skippedFiles,0)
  assert.deepEqual(after,before)
  config('version=1\n[analysis]\nmaxFiles=1\n[gate]\nfailOn="warning"')
  assert.equal(scanProduct(root).gate.ok,false)
})

test('no cache on read, and empty inputs never pass a static check', async t=>{
  const {root} = project(t)
  assert.deepEqual(await history(root),{runs:[]})
  const snapshot = scanProduct(root)
  assert.equal(snapshot.gate.ok,false)
  await assert.rejects(drift(root,snapshot),/No snapshot/)
  assert.deepEqual(readdirSync(root),[])
})

test('cache cannot be redirected and snapshots do not overwrite an existing report',async t=>{
  const {root,file,write} = project(t)
  const other = project(t)
  write('ink.css','p {color:#111}')
  mkdirSync(file('.design-loop'))
  symlinkSync(other.root,file('.design-loop/cache'))
  await assert.rejects(save(root,scanProduct(root)),/without links/)
  assert.deepEqual(readdirSync(other.root),[])
  rmSync(file('.design-loop/cache'))
  mkdirSync(file('.design-loop/cache'))
  const path = '.design-loop/cache/report-1.html'
  write(path,'reserved')
  await assert.rejects(save(root,scanProduct(root)),{code:'EEXIST'})
  assert.equal(readFileSync(file(path),'utf8'),'reserved')
  assert.deepEqual(await history(root),{runs:[]})
  rmSync(file(path))
  const first = await save(root,scanProduct(root))
  assert.equal(first.run,1)
  linkSync(file('.design-loop/state.sqlite'),other.file('copy'))
  await assert.rejects(save(root,scanProduct(root)),/Unsafe/)
})

test('saved graph, tokens and findings evolve without persisting the raw source',async t=>{
  const {root,file,write} = project(t)
  write('card.css',':root{--ink:#111} .card{color:var(--ink)}')
  write('Card.tsx',`import './card.css'; export const Card=()=> <div>THE_PRIVATE_COPY</div>`)
  const first = await save(root,scanProduct(root))
  for (const name of [first.report,'.design-loop/state.sqlite'])
    assert.equal(readFileSync(file(name)).includes('THE_PRIVATE_COPY'),false)
  write('Page.tsx',`import {Card} from './Card'; export function Page(){return <Card/>}`)
  write('card.css',':root{--ink:#aaa} .card{color:var(--ink);background:#fff}')
  const next = scanProduct(root)
  const delta = await drift(root,next)
  assert.ok(delta.sourceChanged)
  assert.ok(delta.nodes.added.length && delta.edges.added.length)
  assert.equal(delta.findings.added[0][0],'design.contrast')
  assert.equal(delta.tokens.removed[0][1],'#111')
  const second = await save(root,next)
  assert.ok(existsSync(file(first.report)) && existsSync(file(second.report)))
  assert.deepEqual((await history(root)).runs.map(r=>r.run),[2,1])
  assert.equal((await drift(root,next)).sourceChanged,false)
})

test('invalid CLI combinations fail without silently enabling writes',t=>{
  const {run,root} = project(t)
  for (const args of [['impact'],['scan','--write','--input','abc'],['check','--write'],
    ['review','--root','.','--root','.'],['mcp'],['browser','--html','../index.html']]) {
    const child = run(args)
    assert.equal(child.status,2,child.stderr)
    assert.equal(child.stdout,'')
  }
  assert.deepEqual(readdirSync(root),[])
})

test('installed MCP dispatch reads real graph and review summaries, keeps responses bounded and writes nothing',t=>{
  const {run,root,write} = project(t)
  write('Box.tsx','export const Box = () => <section>THE_PRIVATE_COPY</section>')
  write('style.css','section {color:#999;background:white}')
  const _meta = {'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{}}
  const calls = ['scan','impact','design','recall','status'].map((name,id) => JSON.stringify({
    jsonrpc:'2.0',id,method:'tools/call',params:{_meta,name,arguments:id===1 ? {target:'Box.tsx'} : {}}
  }))
  const child = run(['mcp','--root',root],calls.join('\n')+'\n')
  assert.equal(child.status,0,child.stderr)
  assert.doesNotMatch(child.stdout,/THE_PRIVATE_COPY|#999/)
  const replies = child.stdout.trimEnd().split('\n').map(line=> JSON.parse(JSON.parse(line).result.content[0].text))
  assert.equal(replies[0].counts.components,1)
  assert.ok(replies[1].affected.includes('Box.tsx#component:Box'))
  assert.equal(replies[2].findings[0].rule,'design.contrast')
  assert.deepEqual(replies[3].matches,[])
  assert.deepEqual(replies[4].reviews,[])
  assert.deepEqual(readdirSync(root).sort(),['Box.tsx','style.css'])
})

test('impact reports gaps when a consumer fails to parse',t=>{
  const {write,run} = project(t)
  write('Button.tsx','export const Button = () => <button>Apply</button>')
  write('Broken.tsx',"import {Button} from './Button'; export const Broken = () => <Button")
  const result = JSON.parse(run(['impact','./Button.tsx','--json']).stdout)
  assert.ok(result.limits.length)
  assert.equal(result.findings[0].rule,'unsupported-script')
})

test('a locked SQLite reader cannot strand a report or prevent later saves',async t=>{
  const {DatabaseSync} = await import('node:sqlite')
  const {root,file,write} = project(t)
  write('theme.css','p{color:red}')
  const scan = scanProduct(root)
  await save(root,scan)
  const reader = new DatabaseSync(file('.design-loop/state.sqlite'),{readOnly:true})
  try {
    reader.exec('BEGIN')
    reader.prepare('SELECT * FROM runs').get()
    await assert.rejects(save(root,scan),/locked/)
    assert.equal(existsSync(file('.design-loop/cache/report-2.html')),false)
  } finally { reader.close() }
  assert.equal((await save(root,scan)).run,2)
})
