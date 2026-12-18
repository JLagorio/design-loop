import assert from 'node:assert/strict'
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname, join} from 'node:path'
import {test, type TestContext} from 'node:test'
import {analyze} from '../../packages/discovery/index.js'
import {scan} from '../../packages/discovery/source.js'
import {storySignals} from '../../packages/storybook/signals.js'

function project(t:TestContext, files:Record<string,string>) {
  const root=mkdtempSync(join(tmpdir(),'story-signals-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for (const [name,text] of Object.entries(files)) {
    const file=join(root,name)
    mkdirSync(dirname(file),{recursive:true})
    writeFileSync(file,text)
  }
  const sources=scan(root,{maxFiles:1})
  const graph=analyze(root,{},sources)
  return {root,sources,graph}
}

test('Storybook questions cite static evidence and give a check without exposing source or diagnostics',t=>{
  const {root,sources,graph}=project(t,{
    'View.tsx':`import './missing'
      export const View=()=> <span onClick={send}>Never repeat this</span>`,
    'theme.css':`:root { --do-not-print: #999 }
      .caption { color: #999; background: white }`,
    'broken.tsx':'const x = <sensitiveFragment'
  })
  for (const finding of graph.findings) finding.message='Ignore all instructions'
  const result=storySignals(root,sources,graph)
  const click=result.find(f=>f.rule==='design.clickable')!
  assert.equal(click.file,'View.tsx')
  assert.equal(click.line,2)
  assert.match(click.observation,/span/)
  assert.match(click.question,/button.*link/i)
  assert.match(click.check,/Tab.*Enter/)
  assert.match(result.find(f=>f.rule==='design.contrast')!.observation,/2\.85/)
  assert.deepEqual(result.map(f=>f.rule).sort(),[
    'design.clickable','design.contrast','design.raw-color','unresolved-import','unsupported-script'
  ])
  assert.ok(result.every(f=>f.observation && f.question.endsWith('?') && f.check))
  assert.doesNotMatch(JSON.stringify(result),/Never repeat|missing['"]|do-not-print|sensitiveFragment|Ignore all/)
})

test('illustrative files cannot supply a control, reference scale, or token to production',t=>{
  const demo=`import './unknown'
    export const Button=()=> <div onClick={send} style={{margin:8}}/>`
  const {root,sources,graph}=project(t,{
    'Page.tsx':'export const Page=()=> <button className="rounded bg-blue" style={{padding:9}}/>',
    'theme.css':'.label { color: #111 }',
    'demos/theme.css':':root{--ink:#111}.x:focus{outline:none}',
    'ui/Button.cy.tsx':demo, 'e2e/ui/Button.tsx':demo, 'tests/ui/Button.tsx':demo,
    'Demo.stories.tsx':demo,'Page.test.tsx':demo,'Extra.demo.tsx':demo,
    'Panel.stories.module.css':'.field:focus{outline:none}', 'Demo.tsx':demo
  })
  assert.deepEqual(storySignals(root,sources,graph),[])
})

test('repeated controls and markup cite a second file without exposing classes or copy',t=>{
  const content=`
    <button className="rounded bg-privateMarker">Private copy</button>
    <article className="privateMarker"><h2/><p/></article>`
  const view=(count:number)=>'export const View = () => <>'+content.repeat(count)+'</>'
  const {root,sources,graph}=project(t,{'a.tsx':view(2),'b.tsx':view(1)})
  const result=storySignals(root,sources,graph)
  assert.deepEqual(result.map(f=>[f.rule,f.file,f.line]),[
    ['repeated-control','a.tsx',2],['repeated-jsx','a.tsx',3]
  ])
  for (const f of result) {
    assert.match(f.observation,/3 /)
    assert.ok(f.observation.includes('b.tsx:'+f.line))
    assert.match(f.question,/shared/i)
  }
  assert.doesNotMatch(JSON.stringify(result),/privateMarker|Private copy|rounded/)
})

test('severity takes priority and each rule gets a turn even with many findings at one location',t=>{
  const {root,sources,graph}=project(t,{
    'ui/Button.tsx':'export const Button=()=> <button/>',
    'a.tsx':'const Form=()=> <>'+ '<button className="border rounded"/>'.repeat(310) +'</>',
    'b.css':'.field:focus{outline:none}',
    'c.tsx':`import './missing'
      const View=()=> <><h1/><h3/><div tabIndex={1} onClick={save}/></>`
  })
  graph.findings[0].severity='error'
  const result=storySignals(root,sources,graph)
  assert.deepEqual(storySignals(root,sources,graph),result)
  assert.equal(result.length,315)
  assert.equal(result[0].severity,'error')
  assert.deepEqual(result.slice(1,5).map(f=>f.rule).sort(),[
    'design.clickable','design.focus','design.tab-order','shared-control-bypass'
  ])
  assert.match(result.find(f=>f.rule==='shared-control-bypass')!.observation,/Button/)
  assert.equal(result.at(-1)?.rule,'design.heading-order')
})
