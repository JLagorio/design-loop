import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync} from 'node:fs'
import {test} from 'node:test'
import {chromium} from 'playwright-core'
import {alternatives,prototype} from '../../packages/partner/explore.js'
import type {Opportunity,Trait} from '../../packages/partner/types.js'

function trial(workflow:string,traits:Trait[]):Opportunity {
  const item={id:'draft',workflow,traits,title:'Keep the target clear',hypothesis:'Users may mix up similar names.',
    metric:'Count wrong-target actions',score:75,reason:'Two adjacent targets',evidence:[{file:'view.tsx',line:4}]}
  return {...item,options:alternatives(item)}
}

test('task and priority change the interactions, costs and decision points',()=>{
  const navigation=trial('Navigate from Library',['context','clarity','speed'])
  const removal=trial('Delete entry in List',['confirmation','recovery','context'])
  const save=trial('Save changes',['recovery','context'])
  const naming=trial('Set chapter title',['clarity','confirmation','context'])
  const access=trial('Use Picker by keyboard',['accessibility','clarity'])
  for (const item of [navigation,removal,save,naming,access]) {
    assert.deepEqual(item.options,alternatives(item))
    assert.deepEqual(item.options.map(o=>o.id),['inline','guided','queue','split'])
    assert.equal(new Set(item.options.map(o=>o.steps[0])).size,4)
    for (const option of item.options) {
      assert.ok(option.steps.join(' ').includes(item.workflow))
      assert.ok(option.risk && option.benefits.length && option.costs.length)
      assert.ok(!option.costs.some(c=>option.benefits.includes(c)))
    }
  }
  assert.match(navigation.options[0].steps[2],/Back.*Library/)
  assert.match(removal.options[0].risk,/reversed/)
  assert.match(removal.options[2].steps.at(-1)!,/Confirm.*named IDs/)
  assert.match(trial('Discard changes',['confirmation']).options[0].steps[1],/Discard/)
  assert.ok(removal.options[3].benefits.includes('confirmation'))
  assert.ok(!navigation.options[3].benefits.includes('confirmation'))
  assert.match(save.options[2].steps.join(' '),/pending.*interruption.*retry/i)
  assert.match(naming.options[3].steps.join(' '),/title.*saved version/)
  assert.match(access.options[0].steps[1],/Enter/)
  assert.ok(access.options[1].benefits.includes('accessibility'))
})

test('project text is inert, and the offline trial allows only its two constant resources',()=>{
  const item=trial('Save changes',['clarity'])
  const clean=prototype(item,'split')
  assert.equal(clean,prototype(item,'split'))
  assert.match(clean,/Offline simulation/)
  assert.match(clean,/Recommended for testing/)
  assert.doesNotMatch(prototype(item,''),/Recommended for testing/)
  const payload='</script></style></title><svg onload="alert(1)"><img src="https://invalid.example/">'
  item.related=item.workflow=item.title=item.metric=item.hypothesis=payload
  item.options[0].id=item.options[0].title=item.options[0].risk=item.options[0].steps[0]=payload
  const html=prototype(item,payload)
  assert.match(html,/&lt;svg onload=&quot;/)
  assert.doesNotMatch(html,/<img|<svg|unsafe-inline|unsafe-eval|<link|<iframe|innerHTML/)
  assert.match(html,/default-src 'none'/)
  for (const tag of ['style','script']) {
    const content=(s:string)=>s.split('<'+tag+'>')[1].split('</'+tag+'>')[0]
    assert.equal(content(html),content(clean))
    assert.ok(html.includes("'sha256-"+createHash('sha256').update(content(html)).digest('base64')+"'"))
  }
})

const executablePath=[process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,process.env.CHROMIUM_PATH,chromium.executablePath()]
  .find(path=>path&&existsSync(path))

test('offline trials recover per design, expose wrong actions, retain drafts and step through authored options',
  {skip:!executablePath},async t=>{
  const browser=await chromium.launch({executablePath})
  t.after(()=>browser.close())
  const page=await browser.newPage({offline:true})
  const errors:string[]=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.on('request',r=>errors.push(r.url()))
  page.setDefaultTimeout(4000)
  async function open(item:Opportunity,id:string) {
    await page.goto('about:blank')
    await page.setContent(prototype(item,id))
    assert.equal(await page.locator('article').count(),4)
    assert.equal(await page.locator('#options [aria-pressed=true]').count(),1)
    assert.ok(await page.getByRole('button',{name:/Recommended/}).isVisible())
  }
  const button=(name:string|RegExp)=>page.getByRole('button',{name,exact:typeof name==='string'})
  const click=(name:string|RegExp)=>button(name).click()
  const status=()=>page.getByRole('status').textContent()
  const fail=()=>page.getByLabel('Fail next action').check()
  await open(trial('Delete entry',['confirmation','context']),'queue')
  await click('Stage #41')
  await click('Stage #14')
  await click('Unstage #41')
  await fail()
  await click('Interrupt')
  await click(/Act in place/)
  await click('Remove #41')
  assert.equal(await status(),'Check the target · #41')
  await click('Undo simulation')
  assert.ok(await button('Remove #41').evaluate(b=>b===document.activeElement))
  await click(/Stage a batch/)
  await click('Resume')
  assert.equal(await status(),'Pending · #14')
  await click('Confirm and remove staged items')
  assert.equal(await status(),'Action failed for #14')
  await click('Retry')
  assert.equal(await status(),'Task complete · #14')
  assert.match(await page.locator('[data-record="41"]').innerText(),/Active/)
  assert.match(await page.locator('[data-record="14"]').innerText(),/Remove simulated/)
  await click('Reset trial')
  assert.ok(await button('Stage #14').isVisible())
  await click(/Review first/)
  await button('Review #14').press('Enter')
  await page.keyboard.press('Tab')
  assert.ok(await button('Remove selection').evaluate(b=>b===document.activeElement))
  await click('Back')
  assert.ok(await button('Review #14').evaluate(b=>b===document.activeElement))
  await click(/Compare effects/)
  await click('Select #14')
  await click('Remove selection')
  assert.equal(await status(),'Task complete · #14')

  const discard=trial('Discard file in Changes',['confirmation','recovery'])
  assert.ok(discard.options.every(o=>o.steps.join(' ').includes('restores a tracked file')))
  await open(discard,'guided')
  await click('Review #14')
  assert.match(await page.locator('[data-impact]:visible').innerText(),/Previous version restored/)
  await click('Back')
  await click('Review #41')
  assert.match(await page.locator('[data-impact]:visible').innerText(),/New file removed/)

  const rename=trial('Set note title',['clarity','confirmation','context'])
  rename.related='Rename note'
  rename.options=alternatives(rename)
  assert.ok(rename.options.every(o=>o.steps.join(' ').includes('Rename note')))
  await open(rename,'split')
  const field=page.getByRole('textbox')
  await field.fill('Juniper East')
  await click('Save')
  assert.match(await status()??'',/already taken/)
  await page.setViewportSize({width:320,height:360})
  for (const mode of ['inline','split']) {
    await open(rename,mode)
    await field.fill('Juniper West!')
    await page.getByRole('combobox').selectOption('file')
    await button('Interrupt').press('Enter')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    assert.ok(await field.evaluate(b=>b===document.activeElement))
    assert.equal(await field.inputValue(),'Juniper West!')
    assert.match(await status()??'',/Archive\/Juniper.md → Archive\/Juniper West!.md/)
    assert.match(await page.locator('.effect:visible').innerText(),/Draft resumed/)
    for (const target of [field,page.locator('.effect:visible'),button('Save')]) {
      const box=await target.boundingBox()
      assert.ok(box && box.y>=0 && box.y+box.height<=360,JSON.stringify(box))
    }
    await page.keyboard.press('Enter')
    assert.ok(await field.isVisible())
  }
  await click('Save')
  assert.equal(await status(),'Check the scope')
  assert.equal(await page.locator('#final-effect').innerText(),'Archive/Juniper.md → Archive/Juniper West!.md')
  await click('Undo')
  await click('Save')
  assert.equal(await status(),'Task complete')
  assert.equal(await page.locator('#final-effect').innerText(),'Archive/Juniper.md · Filename unchanged')
  await click('Undo')

  const draft=trial('Save changes',['recovery'])
  await open(draft,'queue')
  await field.fill('New draft <em>kept</em>')
  await click('Stage change')
  await click('Interrupt')
  await click('Resume')
  assert.equal(await page.locator('.draft-value:visible').innerText(),'New draft <em>kept</em>')
  await fail()
  await click('Save')
  await click('Cancel')
  assert.equal(await field.inputValue(),'New draft <em>kept</em>')
  await click('Stage change')
  await click('Save')
  assert.equal(await page.locator('#value').innerText(),'New draft <em>kept</em>')

  draft.related='Update metadata'
  draft.options=alternatives(draft)
  await open(draft,'queue')
  await click('Stage change')
  await fail()
  await click('Save')
  assert.equal(await status(),'Partial completion')
  assert.match(await page.locator('#partial').innerText(),/Update metadata.*pending/)
  await fail()
  await click('Retry pending step')
  await click('Interrupt')
  await click('Resume')
  await click('Retry pending step')
  assert.equal(await status(),'Task complete')
  assert.equal(await page.locator('#first-count').innerText(),'1')

  const authored=trial('Open from Library',['context'])
  authored.options[1]={...authored.options[1],id:'preview',title:'Long'.repeat(120),steps:['Choose a source','Review the path']}
  await open(authored,'preview')
  for (const width of [320,375,768,1280]) {
    await page.setViewportSize({width,height:760})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
  }
  await click('Select #14')
  await click('Next step')
  await click('Interrupt')
  await click('Resume')
  assert.match(await page.locator('.step:visible').innerText(),/Review the path/)
  await click('Previous step')
  assert.match(await page.locator('.step:visible').innerText(),/Choose a source/)
  await click('Next step')
  await click('Open selection')
  await click('Back')
  assert.ok(await button('Select #14').evaluate(b=>b===document.activeElement))
  assert.deepEqual(errors,[])
})

test('partial saves always explain recovery and authored proposals own their steps',()=>{
  const task={...trial('Save changes',['recovery','context']),related:'Update index'}
  for(const option of alternatives(task)) assert.match(option.steps.join(' '),/retry only the failed step/i)
  const html=prototype({...task,id:'proposal-custom'},'inline')
  assert.equal(html.match(/data-mode="custom"/g)?.length,4)
})
