import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {test} from 'node:test'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import type {ProductArea,ProductReport} from '../../packages/init/finish-types.js'
import {renderProductReport} from '../../packages/init/product-report.js'

function fixture():ProductReport {
  const area=(key:string,state:ProductArea['state'],fields:Partial<ProductArea>={}):ProductArea=>({
    id:'src/'+key, key:key+'-012345abcdef', page:'areas/'+key+'-012345abcdef.md',
    path:'.design-loop/knowledge/'+key+'-012345abcdef.md', files:3,components:2,findings:1,state,sources:[],
    ...fields
  })
  const source='src/orders/Review.tsx'
  const location={file:source,line:23}
  const service='src/lib/orders.ts'
  const event={name:'onSubmit',handler:'placeOrder',...location}
  const link={path:[source,service],relation:'direct' as const}
  const native={command:'save_options',file:'src/native.ts',line:76,targets:[{file:'desktop/src/options.rs',line:42}]}
  const digest='a'.repeat(64)
  const engine='1.0.0'
  return {
    product:'Market desk',engine,digest,investigation:'partial',
    areas:[
      area('orders','source-checked',{task:'Place a spare parts order',behavior:'The cart sends its saved item count.',
        consequence:'Warehouse staff receive a single order.',risk:'Check a second submission after a failed response.',
        sources:[source+':23',service+':49'],test:'tests/order.spec.ts:33',assertion:'Checks the final order count.'}),
      area('returns','source-checked',{task:'Request a refund',behavior:'A return starts in the order view.',
        consequence:'The return updates the original receipt.',risk:'Check the refund limit.',
        gap:'Reopen the receipt after a partial refund.',sources:['src/Return.tsx:54']}),
      area('quotes','unresolved',{task:'Refresh a quote',unknown:'The pricing source changes by tenant.',
        next:'Check two separate tenants.',sources:['src/Quotes.ts:44']}),
      area('search','pending'),area('inventory','invalid',{reason:'A cited line is blank.'}),
      area('profile','stale',{reason:'Older revision',task:'Old work',behavior:'Stale claim',sources:['outdated.ts:1']})
    ],
    review:{id:'check-123',state:'blocked',files:11,areas:2,roles:[
      {role:'design',state:'blocked'},{role:'engineering',state:'pass'}]},
    survey:{total:6,'source-checked':2,unresolved:1,pending:1,invalid:1,stale:1},
    learning:{patterns:4,recurrent:2,conflicts:1,active:3},
    gaps:['Keyboard recovery remains untested.'],
    baseline:{
      version:1,engine,digest,sourceDigest:'b'.repeat(64),counts:{files:18,components:12,stories:4,tokens:31,findings:2,nodes:54,edges:81},
      stack:['React','TypeScript'],backend:{Rust:3},appRoots:['app'],stages:[],limits:['Two private imports excluded.'],next:'Compare checkout behavior.',
      stats:{
        components:{reuseCandidates:7},profile:{},styles:{},
        architecture:{boundaryCrossings:4,sharedWithIO:1,cycles:3},
        system:{tokens:31,aliases:6,unresolved:3,variants:7,bespokeStyles:9}
      },
      storybook:{state:'configured',configFiles:['.storybook/main.js'],storyFiles:['Orders.stories.tsx'],
        unlinkedComponents:['Filters'],sourceWithoutIndex:[],freshness:'unknown',verification:'not-run'},
      findings:[
        {category:'architecture',rule:'architecture.cycle',message:'Order modules import each other.',severity:'warning',confidence:'high',action:'Follow each import.',...location},
        {category:'components',rule:'competing-control',message:'This overlay resembles a shared control.',severity:'warning',confidence:'medium',action:'Compare focus behavior.',...location,
          related:[{file:'src/ui/Dialog.tsx',line:22}]}
      ],
      workflow:{
        version:1,engine,sourceDigest:'b'.repeat(64),verification:'not-run',
        stats:{traces:2,withEvents:2,withSharedComponents:1,withTests:1,withWrites:1,withGaps:1},
        traces:[
          {...location,area:'src/orders',routes:['/checkout'],screens:['Review'],events:[event],state:[],nativeCalls:[],
            components:[{name:'Confirm',shared:true,file:'src/ui/Button.tsx',line:4,...link}],
            writes:[{...link,event,file:service,line:49,kind:'HTTP POST'}],
            tests:[{file:'tests/order.spec.ts',line:11,target:service,...link,match:'write-import'}],gaps:[]},
          {file:'src/options.tsx',line:43,area:'src/profile',routes:[],screens:['Options'],events:[event],state:[],writes:[],
            components:[],nativeCalls:[{...native,...link,event}],tests:[],gaps:['No matching component test.']}
        ],nativeCalls:[native],limits:[]
      }
    }
  }
}

test('the product report distinguishes current observations, stale notes and the review sample',()=>{
  const data=fixture()
  const html=renderProductReport(data)
  assert.equal(html,renderProductReport(data))
  for(const needle of ['Independent review · blocked','source survey is partial','areas still need investigation',
    'Warehouse staff','tests/order.spec.ts:33','The pricing source changes','A cited line is blank.',
    'Keyboard recovery remains untested.', 'Two private imports excluded.', 'HTTP POST', 'src/lib/orders.ts:49',
    'save_options','desktop/src/options.rs:42','Declared variants','Order modules import each other.',
    'src/ui/Dialog.tsx:22','Knowledge conflicts',data.digest,'Story coverage',
    'href="../areas/orders-012345abcdef.md"','href="../knowledge/returns-012345abcdef.md"','href="baseline.html"'])
    assert.ok(html.includes(needle),needle)
  assert.doesNotMatch(html,/Stale claim|outdated\.ts|knowledge\/profile-012345abcdef/)
  assert.equal(html.match(/class="area"/g)?.length,6)
  data.review.state='verified'
  assert.match(renderProductReport(data),/receipt applies only to the reviewed sample/)
  data.areas=data.areas.slice(0,2)
  data.survey={total:2,'source-checked':2,invalid:0,pending:0,stale:0,unresolved:0}
  assert.match(renderProductReport(data),/coverage limits remain/)
  data.investigation='complete'
  assert.match(renderProductReport(data),/Every identified area has a current source account/)
})

test('all survey entries remain available without script and empty products remain unsupported',()=>{
  const d=fixture()
  const area=d.areas[3]
  d.areas=Array.from({length:1201},(_,i)=>({...area,id:'store/item-'+i}))
  d.survey={total:1201,pending:1201,invalid:0,stale:0,unresolved:0,'source-checked':0}
  let html=renderProductReport(d)
  assert.equal(html.match(/class="area"/g)?.length,1201)
  assert.match(html,/store\/item-1200/)
  assert.match(html,/Static leads to investigate/)
  d.investigation='unsupported'
  d.areas=[]
  d.survey.total=d.survey.pending=0
  d.baseline.findings=[]
  delete d.baseline.workflow
  delete d.baseline.stats.system
  html=renderProductReport(d)
  assert.match(html,/No production areas were identified/)
  assert.match(html,/No supported interactive path/)
  assert.doesNotMatch(html,/id="filters"|100%<\/strong>|Every identified area has/)
})

test('untrusted values stay inert and the only active resource hashes are constant',()=>{
  const payload='</title></style></script><svg onload="alert(1)"><img src="https://example.invalid/">&'
  const clean=renderProductReport(fixture())
  const d=fixture()
  d.product=d.engine=d.digest=d.review.state=d.areas[0].task=d.areas[0].risk=d.areas[0].id=payload
  d.baseline.stack=[payload]
  d.baseline.workflow!.traces[1].nativeCalls[0].command=payload
  d.areas[0].path='../.design-loop/knowledge/../../bad.html'
  d.areas[0].page='areas/../bad.html'
  d.areas[1].path='javascript:void(0)'
  d.areas[1].page='areas/x-012345abcdef.md" onclick="bad()'
  d.review.roles[0].role=payload
  d.gaps=[payload]
  const html=renderProductReport(d)
  assert.match(html,/&lt;svg onload=&quot;alert\(1\)&quot;&gt;/)
  assert.doesNotMatch(html,/<img|<svg onload|bad\.html|javascript:|onclick=|unsafe-inline|unsafe-eval|<iframe|\ssrc="|<link/)
  for(const match of html.matchAll(/href="([^"]+)"/g))
    assert.match(match[1],/^(?:#[a-z0-9-]+|baseline\.html|current\/[A-Z]+\.md|\.\.\/[a-z-]+\/[A-Za-z0-9-]+\.(?:json|md))$/)
  for(const tag of ['style','script']) {
    const extract=(content:string)=>content.split('<'+tag+'>')[1].split('</'+tag+'>')[0]
    const bytes=extract(html)
    assert.equal(bytes,extract(clean))
    assert.ok(html.includes("'sha256-"+createHash('sha256').update(bytes).digest('base64')+"'"))
  }
  assert.match(html,/default-src 'none'/)
})

const executablePath=[process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,process.env.CHROMIUM_PATH,chromium.executablePath()]
  .find(p=>p&&existsSync(p))

test('offline responsive layout, keyboard filtering, hidden targets, print and script-free access',{skip:!executablePath},async t=>{
  const browser=await chromium.launch({executablePath})
  const dir=mkdtempSync(join(tmpdir(),'dl-product-report-'))
  t.after(async()=>{await browser.close();rmSync(dir,{recursive:true,force:true})})
  const data=fixture()
  const path=join(dir,'product.html')
  const url=pathToFileURL(path).href
  const long='supercalifragilistic'.repeat(45)
  data.areas[3].id=long
  data.areas[0].sources.push('src/'+long+'.tsx:42')
  data.baseline.workflow!.traces[0].tests[0].file=long+'.test.ts'
  writeFileSync(path,renderProductReport(data))
  const errors:string[]=[]
  const page=await browser.newPage({offline:true})
  page.setDefaultTimeout(10000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text())})
  page.on('request',request=>{if(request.url()!==url) errors.push(request.url())})
  await page.goto(url)
  const areas=page.locator('.area:visible')
  const search=page.getByRole('searchbox')
  const gap=page.getByRole('button',{name:'Test gaps 1'})
  assert.equal(await areas.count(),6)
  await page.evaluate(()=>document.querySelectorAll('details').forEach(d=>{d.open=true}))
  for(const width of [320,375,768,1280]) {
    await page.setViewportSize({width,height:840})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
    assert.equal(await page.locator('.ring').isVisible(),width>760)
    const metrics=await page.locator('.metrics>div').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().top))
    assert.equal(new Set(metrics).size,width>760?1:2)
    assert.ok(await page.locator('button, input').evaluateAll(nodes=>nodes.every(node=>node.getBoundingClientRect().height>=44)))
  }
  await page.setViewportSize({width:375,height:740})
  await page.evaluate(()=>document.querySelectorAll('details').forEach(d=>{d.open=false}))
  await search.fill('WAREHOUSE  Order.spec.ts')
  assert.equal(await areas.count(),1)
  await gap.focus()
  await page.keyboard.press('Enter')
  assert.equal(await gap.getAttribute('aria-pressed'),'true')
  assert.equal(await areas.count(),0)
  assert.equal(await page.getByRole('status').innerText(),'0 of 6 areas shown')
  assert.ok(await page.getByText('No areas match.',{exact:false}).isVisible())
  await page.getByRole('button',{name:'Reset filters'}).click()
  assert.ok(await search.evaluate(node=>node===document.activeElement))
  await gap.click()
  assert.equal(await areas.count(),1)
  await page.locator('.jump').first().click()
  assert.equal(await areas.count(),6)
  const summary=page.locator('#area-2 summary')
  assert.ok(await page.locator('#area-2[open]').count())
  await summary.focus()
  await page.keyboard.press('Space')
  assert.equal(await page.locator('#area-2[open]').count(),0)
  await gap.click()
  await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')))
  assert.equal(await page.locator('.area[open]:visible').count(),6)
  await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')))
  assert.equal(await areas.count(),1)
  await page.emulateMedia({media:'print'})
  assert.equal(await areas.count(),6)
  await page.emulateMedia({media:'screen'})
  assert.equal(await areas.count(),1)
  const staticPage=await browser.newPage({offline:true,javaScriptEnabled:false,viewport:{width:375,height:760}})
  await staticPage.goto(url)
  assert.equal(await staticPage.locator('.area:visible').count(),6)
  assert.ok(!await staticPage.locator('#filters').isVisible())
  await staticPage.locator('#area-0 summary').click()
  assert.ok(await staticPage.getByText('Checks the final order count.').isVisible())
  assert.deepEqual(errors,[])
})
