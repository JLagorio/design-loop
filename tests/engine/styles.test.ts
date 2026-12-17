import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyzeStyles } from '../../packages/frontend/styles.js'
import type { Graph } from '../../packages/discovery/index.js'

const empty = {nodes:[], edges:[]}
function report(files:Record<string,string>, graph:Pick<Graph,'nodes'|'edges'> = empty){
  return analyzeStyles(new Map(Object.entries(files)),graph)
}

test('a local specificity override includes the shared selector declaration and suppresses weaker advice',()=>{
  const out=report({
    'components/Button.css':'.save { color: var(--ink); padding:var(--space) }',
    'features/Edit.css':'.card .other { color: red }\n.panel .save { color:red !important; padding:17px !important; border-radius: 5px !important }'
  })
  assert.equal(out.stats.importantDeclarations,3)
  assert.deepEqual(out.findings.map(f=>[f.rule,f.file,f.line]),[['style.override','features/Edit.css',2]])
  assert.deepEqual(out.findings[0].related,[{file:'components/Button.css',line:1}])
  assert.match(out.findings[0].action,/variant/i)
})

test('skip nonconflicting properties, unrelated scoped classes, non-target selectors, pseudo exclusions and identical values',()=>{
  const out=report({
    'ui/Button.css':'.save {color:blue;padding:4px}',
    'components/Dialog.module.css':'.label {color:green}',
    'features/pages.css':'.item .save{margin:3px}\n.item .save{color:blue}\n.item .label{color:blue}\n.save .item{color:black}\n.item:not(.save){color:white}',
    'src/Catalog.stories.tsx':'export const A=()=><div className="px-[13px] text-[#ffaabb]"/>'
  })
  assert.deepEqual(out.findings,[])
  assert.equal(out.stats.ignoredExamples,1)
})

test('isolates visual !important clusters and framework overrides from accessibility utilities',()=>{
  const out=report({'pages/cart.css':`
    .price{ color:red!important; background:blue !important; padding: 16px!important }
    .sr-only {position:absolute!important;white-space:nowrap!important;width:1px!important;overflow:hidden!important}
    .drawer .MuiButton-root{color: blue; padding:8px;}
    .price-small{color:red!important;}
    @media (prefers-reduced-motion: reduce){*{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
  `})
  assert.deepEqual(out.findings.map(f=>f.rule),['style.important','style.override'])
})

test('groups one-off style literals only when several scales diverge and ignores declared tokens',()=>{
  const out=report({'theme.css':':root{--spacing:13px;--nav:#abc}',
    'styles.css':`.badge{padding:15px;font-size:11px;color:#fa1177;border-radius:7px}
    .single{padding:8px 17px 9px 5px}
    .intentional{padding:13px;color:#aabbcc;font-size:12px}
    .size{margin:var(--offset);color:var(--ink);background: url(private.png)}`})
  assert.deepEqual(out.findings.map(f=>[f.rule,f.line]),[['style.one-off',1]])
  assert.equal(out.stats.oneOffClusters,1)
  assert.doesNotMatch(JSON.stringify(out),/private.png/)
})

test('compares static inline objects across files and skips spreads, functions, and dynamic values',()=>{
  const out=report({
    'A.tsx':`export const A=()=> <div style={{ color:'#ace', marginTop:12, borderRadius:'5px' }}>Private</div>`,
    'B.tsx':`export const B=()=> <button style={{ borderRadius:'5px', marginTop:12, color:'#ace' }}/>`,
    'C.tsx':`const C=()=> <div style={{ borderRadius:'5px', marginTop:12, color:'#ace', ...other }}/>`,
    'D.tsx':`const D=()=> <div style={{ borderRadius:'5px', marginTop:12, color:value() }}/>`
  })
  assert.equal(out.stats.repeatedInlineGroups,1)
  assert.deepEqual(out.findings.map(f=>f.rule),['style.inline-repeat'])
  assert.equal(out.findings[0].file,'A.tsx')
  assert.deepEqual(out.findings[0].related,[{file:'B.tsx',line:1}])
  assert.doesNotMatch(JSON.stringify(out),/Private/)
})

test('limits arbitrary values to static design utilities and separates repeated uses from isolated exceptions',()=>{
  const out=report({'Cart.tsx':`export const Cart=()=> <>
    <button className="md:px-[13px] text-[#ab571f] hover:rounded-[3px]"/>
    <div className="w-[100%] group-[.active] bg-[url(private.png)] p-[var(--intended)]"/>
    <div className={'mt-[9px]'}/><aside className="mt-[9px]"/><header className="sm:mt-[9px]"/>
    <span className="pt-[8px]"/>
  </>`})
  assert.equal(out.stats.arbitraryUtilities,7)
  assert.deepEqual(out.findings.map(f=>[f.rule,f.line]),[['style.arbitrary',2],['style.arbitrary',4]])
  assert.doesNotMatch(JSON.stringify(out),/private.png|ab571f/)
})

test('checks component-level visual overrides on an imported UI primitive, excluding layout props and local components',()=>{
  const out=report({'App.tsx':`
    import { Button as Action } from '@mui/material'
    const Panel=()=> <>
      <Action sx={{color:'#fff',fontSize:18,padding:2,borderRadius:4}}/>
      <Other sx={{color:'#fff',fontSize:18,padding:2,borderRadius:4}}/>
      <Action style={{width:'100%',display:'flex',flexGrow:1,alignSelf:'center'}}/>
    </>`})
  assert.equal(out.findings.filter(f=>f.rule==='style.component-override').length,1)
  assert.equal(out.findings.find(f=>f.rule==='style.component-override')?.line,4)
})

test('malformed sources and ambiguous paths produce bounded reports and never execute application code',()=>{
  const out=report({'broken.css':'div{background:"private',
    'broken.tsx':'const node=<private', 'empty.tsx':'throw Error("private")',
    'valid.scss':'.a{color:white;}', 'theme.css':'.card{background:url(private.svg)}'})
  assert.ok(out.limits.length)
  assert.doesNotMatch(JSON.stringify(out),/private/)
  assert.deepEqual(out.findings,[])
})

test('multiple production importers provide evidence for shared CSS outside conventionally named folders',()=>{
  const files = {'styles/base.css':'.tile{padding:1rem}', 'Cart.css':'.drawer>.tile{padding:2rem}'}
  const edge = (from:string)=>({from,to:'styles/base.css',kind:'imports'})
  const ignored = report(files,{nodes:[],edges:[edge('Cart.tsx'),edge('Shelf.stories.tsx'),edge('Cart.tsx')]})
  assert.deepEqual(ignored.findings,[])
  const out = report(files,{nodes:[],edges:[edge('Cart.tsx'),edge('Shelf.tsx')]})
  assert.equal(out.stats.overrideCandidates,1)
  assert.deepEqual(out.findings[0].related,[{file:'styles/base.css',line:1}])
  const ambiguous = report({...files,'ui/another.css':'.tile{padding:1rem}'},
    {nodes:[],edges:[edge('Cart.tsx'),edge('Shelf.tsx')]})
  assert.deepEqual(ambiguous.findings,[])
})

test('limits report size while preserving total signal counts',()=>{
  const out = report({'Cards.tsx': 'const List = <>' + '<div className="p-[3px] bg-[#f0f]" />'.repeat(1010) + '</>'})
  assert.equal(out.stats.arbitraryUtilities,2020)
  assert.equal(out.findings.length,1000)
  assert.ok(out.limits.includes('Style finding budget reached'))
})

test('keeps separate applications apart and respects identical colors, declaration order and priority',()=>{
  const component = "const Card=()=> <div style={{color:'red', padding:2, borderRadius:3}}/>"
  const out = report({
    'apps/a/ui/Card.css':'.card{color:blue;color:#fff;padding:4px!important}',
    'apps/a/Page.css':'.page .card{color:#ffffff;padding:10px}',
    'apps/b/Page.css':'.page .card{color:blue}',
    'apps/a/Cart.tsx':component,
    'apps/b/Home.tsx':component
  })
  assert.deepEqual(out.findings,[])
})

test('one-off scale counts and token matches stay inside each application or package',()=>{
  for (const folder of ['apps', 'packages']) {
    const file = folder + '/web/src/styles.css'
    const web = {[file]:'.alert{padding:3px; color:#ceac00; border-radius:13px}'}
    const baseline = report(web).findings
    assert.deepEqual(baseline.map(f => [f.rule,f.file]),[['style.one-off',file]])
    for (const duplicate of ['.card{margin:3px}', ':root{--accent:#ceac00}']) {
      const sibling = report({...web,[folder + '/mobile/theme.css']:duplicate})
      assert.deepEqual(sibling.findings,baseline)
      const local = report({...web,[folder + '/web/theme.css']:duplicate})
      assert.deepEqual(local.findings,[])
    }
  }
})
