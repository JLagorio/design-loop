import assert from 'node:assert/strict'
import {cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {test,type TestContext} from 'node:test'
import {Records} from '../../skills/design-loop/scripts/records.mjs'
import {storybook,type StorybookOptions} from '../../packages/storybook/index.js'
import {setupCases} from '../../packages/storybook/setup.js'
import {workflow} from '../../packages/workflows/index.js'

const fixture=process.env.BROWSER_FIXTURE
// A space is valid in an index importPath but omitted from browser source hints.
const story='src/save action/Button.stories.js'
const source='src/Button.js'
const at='2026-12-16T19:01:00Z'

async function gallery(t:TestContext,play=true) {
  const root=realpathSync(mkdtempSync(join(tmpdir(),'loop-completion-')))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const db=new Records(root)
  function put(file:string,body:unknown) {
    mkdirSync(dirname(join(root,file)),{recursive:true})
    writeFileSync(join(root,file),typeof body==='string'?body:JSON.stringify(body))
  }
  async function setup(opts:StorybookOptions={requireComplete:true}) {
    const result=await storybook(root,{setup:true,...opts})
    assert.ok('setup' in result)
    return result
  }
  const files=['package.json','.storybook/main.js','package-lock.json']
  for (const file of files) cpSync(new URL('../../examples/storybook/'+file,import.meta.url),join(root,file))
  put(source,`export function Button() {
    const button=document.createElement('button')
    button.textContent='Save'
    button.onclick=()=>button.textContent='Saved'
    return button
  }`)
  const {matrix,path}=(await setup({write:true})).setup
  const {task}=matrix
  for (const item of matrix.investigations)
    Object.assign(item,{agent:'simulated-'+item.role,source,observation:item.role+' check for a native save button'})
  for (const item of matrix.decisions) item.resolution='Cover the button with the HTML renderer'
  Object.assign(matrix.rows[0].states[0],{file:story,id:'button--ready',expected:'Save changes to Saved on click'})
  put(path,matrix)

  let head:string|undefined,sequence=0
  function send(action:string,state:string,fields={}) {
    const event={version:1,task,id:'step-'+sequence++,action,...(head?{from:head}:{}),...fields}
    const report=workflow(root,{event,write:true})
    assert.ok(report.state!=='board')
    assert.equal(report.state,state,report.issue ?? report.review?.issues.join(' '))
    head=report.head
    return report
  }
  const roles=['storybook','accessibility']
  const plan=send('plan','planned',{kind:'storybook',author:'simulated-author',goal:'Cover the save button',
    files,protect:[source],create:[story],roles,cases:setupCases(matrix)})
  const approval='.design-loop/approvals/gallery.json'
  put(approval,{action:'approve',task,scope:plan.scope,by:'simulated-owner',at,reason:'Exercise save feedback'})
  send('start','executing',{approval})
  const interaction=`async ({canvas,userEvent})=>{
    await userEvent.click(canvas.getByRole('button',{name:'Save'}))
    await expect(canvas.getByRole('button',{name:'Saved'})).toBeVisible()
  }`
  put(story,`import {Button} from '../Button.js'
    import {expect} from 'storybook/test'
    export default {title:'Button',render:Button}
    export const Ready={${play?'play:'+interaction:''}}`)
  const proof='.design-loop/features/'+task+'/artifacts/test.txt'
  put(proof,'Simulated execution evidence')
  function round(action:'submit'|'verify') {
    const reviewers=Object.fromEntries(roles.map(role=>[role,'simulated-'+action+'-'+role]))
    const report=action==='submit'
      ? send(action,'reviewing',{reviewers,subjectDigest:db.snapshot([...files,story]).digest,evidence:[proof]})
      : send(action,'verifying',{reviewers})
    for (const packet of report.review!.packets) {
      const {id,revision,role,reviewer}=packet
      const evidence=packet.evidenceDir+'/trace.txt'
      put(evidence,'Simulated review by '+reviewer)
      put(packet.resultPath,{id,revision,role,reviewer,at,method:'Simulated replay',verdict:'pass',
        subjectDigest:packet.subject.digest,evidence:db.snapshot([evidence]),
        checks:packet.cases.map(c=>({case:c.id,result:'pass',observed:'Simulated '+c.id,evidence}))})
    }
    send('collect',action==='submit'?'reviewed':'complete')
  }
  round('submit')
  return {root,setup,matrix,put,save:()=>put(path,matrix),verify:()=>round('verify')}
}

test('one review round or changed expectations cannot certify the matrix',async t=>{
  const {setup,matrix,save,verify}=await gallery(t)
  const partial=await setup()
  assert.equal(partial.ok,false)
  assert.equal(partial.setup.review.state,'reviewed')
  assert.equal(partial.setup.review.current,false)
  verify()
  const reviewed=await setup()
  assert.equal(reviewed.setup.review.current,true)
  assert.equal(reviewed.ok,false) // Still needs a fresh build.
  matrix.rows[0].states[0].expected='Show a confirmation dialog'
  save()
  const revised=await setup()
  assert.equal(revised.ok,false)
  assert.equal(revised.setup.review.state,'complete')
  assert.equal(revised.setup.review.current,false)
  matrix.rows[0].states=[]
  save()
  assert.match((await setup()).setup.blockers.join(' '),/Missing state Ready/)
})

for (const helper of ['src/stories/labels.js','src/Button.stories.helpers.ts','src/Button.stories.module.css','src/mock/helper.ts'])
test('review scope must include '+helper,async t=>{
  const {setup,put,verify,matrix}=await gallery(t)
  verify()
  put(helper,helper.endsWith('.css')?'.example{padding:5px}':"export const label='Save'")
  const result=await setup()
  assert.equal(result.setup.scope,matrix.scope)
  assert.equal(result.setup.review.state,'complete')
  assert.equal(result.setup.review.current,false)
})

for (const play of [true,false]) test('reviewed setup '+(play?'completes after fresh plays and axe':'rejects a render without a play'),
  {skip:!fixture && 'Set BROWSER_FIXTURE to an installed copy of examples/storybook'},async t=>{
    const {root,verify,setup}=await gallery(t,play)
    verify()
    cpSync(join(fixture!,'node_modules'),join(root,'node_modules'),{recursive:true,verbatimSymlinks:true})
    const result=await setup({compile:true,requireComplete:true})
    assert.equal(result.setup.review.current,true)
    assert.ok(typeof result.verification!=='string',result.setup.blockers.join(' '))
    assert.equal(result.verification.result.ok,true,JSON.stringify(result.verification.result.findings))
    assert.deepEqual(result.verification.entries,[{id:'button--ready',file:story,exportName:'Ready'}])
    assert.deepEqual(result.verification.result.cases.map(c=>[c.id,c.width,c.play,c.axe]),
      [375,1280].map(w=>['button--ready',w,play?'passed':'not-defined','passed']))
    assert.equal(result.state,play?'setup-complete':'setup-partial',result.setup.blockers.join(' '))
    assert.equal(result.ok,play)
    assert.equal(result.setup.counts.verified,play?1:0)
  })

test('successful plays cannot conceal focus lost on removal, including before a later pointer action',
  {skip:!fixture && 'Set BROWSER_FIXTURE to an installed copy of examples/storybook'},async t=>{
    const {root,setup,put}=await gallery(t)
    cpSync(join(fixture!,'node_modules'),join(root,'node_modules'),{recursive:true,verbatimSymlinks:true})
    put(story,`import {Button} from '../Button.js'
      import {expect} from 'storybook/test'
      export default {title:'Button',render:Button}
      const activate=async ({canvas,userEvent},recover=false,pointer=false)=>{
        const original=canvas.getByRole('button')
        original.focus()
        original.onclick=()=>{
          const next=document.createElement('button')
          next.textContent='Continue'
          original.replaceWith(next)
          if(recover) next.focus()
        }
        await userEvent.keyboard('{Enter}')
        const next=canvas.getByRole('button',{name:'Continue'})
        if(pointer) await userEvent.click(next)
        await expect(next).toBeVisible()
      }
      export const Ready={play:async ctx=>activate(ctx)}
      export const ClickAfter={play:async ctx=>activate(ctx,false,true)}
      export const Recovered={play:async ctx=>activate(ctx,true)}
      export const Repeated={play:async ctx=>activate(ctx,true)}`)
    const {matrix,path}=(await setup()).setup
    for (const name of ['ClickAfter','Recovered','Repeated']) matrix.rows[0].states.push({
      file:story,name,id:'button--'+(name==='ClickAfter'?'click-after':name.toLowerCase()),expected:'Check '+name,omit:''})
    const [, ,a,b]=matrix.rows[0].states
    const saved=a.id
    a.id=b.id
    b.id=saved
    put(path,matrix)
    const result=await setup({compile:true,requireComplete:true})
    assert.ok(typeof result.verification!=='string')
    const {cases,findings}=result.verification.result
    assert.equal(cases.length,8)
    assert.ok(cases.every(c=>c.play==='passed' && c.axe==='passed'))
    assert.deepEqual(findings.filter(f=>f.rule==='keyboard.focus-lost').map(f=>f.id).sort(),
      ['button--click-after','button--click-after','button--ready','button--ready'])
    assert.equal(result.verification.ok,false)
    assert.ok(result.setup.blockers.some(b=>b.includes('button--recovered')))
    assert.ok(result.setup.blockers.some(b=>b.includes('button--repeated')))
    assert.ok(result.setup.attention.some(f=>f.rule==='keyboard.focus-lost' && f.ids.includes('button--ready')))
    assert.ok(result.setup.attention.some(f=>f.rule==='same-render' && f.ids.includes('button--recovered') && f.ids.includes('button--repeated')))
  })
