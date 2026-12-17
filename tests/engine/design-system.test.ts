import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {test,type TestContext} from 'node:test'
import {scanProduct} from '../../packages/core/index.js'
import {scan} from '../../packages/discovery/source.js'
import {extractSystem,systemMarkdown} from '../../packages/design/system.js'

function fixture(t:TestContext,sources:Record<string,string>) {
  const root=mkdtempSync(join(tmpdir(),'system-analysis-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for (const [file,value] of Object.entries(sources)) {
    mkdirSync(dirname(join(root,file)),{recursive:true})
    writeFileSync(join(root,file),value)
  }
  const sourcesInBatches=scan(root,{maxFiles:1,maxBytes:8})
  const snapshot=scanProduct(root,sourcesInBatches)
  const system=extractSystem(sourcesInBatches.files,snapshot)
  assert.deepEqual(extractSystem(scan(root).files,snapshot),system)
  return system
}

test('token evidence keeps theme overrides, alias fallbacks and cyclic groups separate from literal values',t=>{
  const system=fixture(t,{
    'theme.css':`:root {
      --ink:#abc; --main:var(--ink);
      --double:var(--missing, var(--reserve, #eee));
      --a:var(--b); --b:var(--a); --alone:var(--alone);
      --decor:url(https://never-retain.invalid);
      --label:'var(--skip-this)'; --tuple:calc(var(--pad) + var(--main));
    }
    [data-theme="night"] { --ink:#000; }
    @media (prefers-color-scheme:dark) { :root { --ink:#fff } }`,
    'main.css':'.heading {color:var(--main);font-size:var(--absent)}',
    'theme.test.ts':"throw Error('never execute')"
  })
  assert.deepEqual(system.cycles,[['--a','--b'],['--alone']])
  const ink=system.tokens.find(t=>t.name==='--ink')!
  assert.deepEqual(ink.definitions.map(d=>[d.scope,d.literal]),[['root','#aabbcc'],['scoped','#000000'],['conditional','#ffffff']])
  assert.deepEqual(system.unresolved.map(r=>r.name).sort(),['--absent','--missing','--pad','--reserve'])
  assert.equal(system.unresolved.find(r=>r.name==='--missing')!.hasFallback,true)
  assert.equal(system.unresolved.find(r=>r.name==='--reserve')!.inFallback,true)
  assert.equal(system.unresolved.find(r=>r.name==='--pad')!.inFallback,false)
  assert.equal(system.stats.aliases,8)
  assert.equal(system.recommendations.find(r=>r.kind==='unresolved-token')?.count,2)
  assert.doesNotMatch(JSON.stringify(system),/skip-this|never-retain|never execute/)
})

test('resolved alias consumers link finite prop choices, defaults, stories, event sites and spreads',t=>{
  const system=fixture(t,{
    'tsconfig.json':'{"compilerOptions":{"paths":{"@/*":["src/*"]}}}',
    'src/ui/Action.tsx':`type Size = 'sm' | 'md' | 'lg'
      type Common = {size?:Size}
      interface Props extends Common {variant?:'danger'|'plain';onClick?:()=>void; label:string}
      export function Action({variant='plain',size='md',onClick,label}:Props) {
        return <button onClick={onClick}>{label}</button>
      }`,
    'src/pages/Start.tsx':`import {Action as Run} from '@/ui/Action'
      export const Start=()=> <><Run label="never-retain" variant="danger" size="sm"/>
        <Run label="never-retain"/><Run {...extra} size="lg"/><Run variant={mode}/></>`,
    'src/examples/Start.tsx':"import {Action} from '@/ui/Action'; export const Demo=()=> <Action size='lg'/>",
    'src/ui/Action.stories.tsx':"import {Action} from './Action'; export default {component:Action}; export const Example = {}"
  })
  const component=system.components.find(c=>c.name==='Action')!
  assert.deepEqual(component.consumers,['src/pages/Start.tsx'])
  assert.equal(component.shared,true)
  assert.deepEqual(component.interactions,[{file:component.file,line:5,event:'onClick'}])
  assert.equal(component.props.find(p=>p.name==='label')?.optional,false)
  const [size,variant]=component.variants
  assert.equal(size.default,'md')
  assert.equal(size.dynamic,1)
  assert.deepEqual(size.options,['lg','md','sm'])
  assert.deepEqual(size.observed.map(v=>[v.value,v.sites.length]),[['md',2],['sm',1]])
  assert.deepEqual(variant.observed.map(v=>v.value),['danger','plain'])
  assert.equal(variant.dynamic,2)
  assert.equal(component.stories.length,1)
  assert.equal(system.recommendations.some(r=>r.kind==='shared-story'),false)
  assert.match(systemMarkdown(system),/Action.*size.*2 of 3/)
  assert.doesNotMatch(JSON.stringify(system),/never-retain/)
})

test('Tailwind resets, static style injection, class recipes and fallback references have separate evidence',t=>{
  const system=fixture(t,{
    'main.css':`@theme inline {
      --color-*:initial; --color-brand:var(--mark);--radius-button:6px;--text-sm:14px;
    }`,
    'src/ui/Icon.tsx':`import {cva as recipe} from 'class-variance-authority'
      const css = \`
         .glyph { --mark: #abc; color: var(--mark) }
      \`
      const styles=recipe('text-sm',{variants:{intent:{save:'hover:bg-brand',cancel:'text-red-500'}},defaultVariants:{intent:'save'}})
      export const Icon=({intent})=> <i style={{color:'var(--mark)'}} className={styles({intent})}/>`,
    'Page.tsx':`import {Icon} from './src/ui/Icon'
      export const Page=()=> <span className="rounded-button p-[3px] bg-brand">
        <Icon intent="cancel"/><b className={cn('bg-brand',ok && "active:text-sm")}/>
      </span>`,
    'Detail.tsx':`export const Detail=()=> <span className="rounded-button  p-[3px] bg-brand"/>`,
    'Debug.test.tsx':`export const Debug=()=> <span className="text-red-500"/>`
  })
  const icon=system.components.find(c=>c.name==='Icon')!
  assert.equal(icon.variants[0].default,'save')
  assert.equal(icon.variants[0].observed[0].value,'cancel')
  assert.equal(system.stats.sharedStyles,1)
  assert.equal(system.tailwind.arbitrary,2)
  assert.equal(system.tailwind.mapped,8)
  assert.deepEqual(system.tailwind.resets,['color'])
  assert.deepEqual(system.tailwind.resetCandidates,[{file:'src/ui/Icon.tsx',line:5}])
  assert.equal(system.css.embedded,1)
  const mark=system.tokens.find(t=>t.name==='--mark')!
  assert.equal(mark.definitions[0].line,3)
  assert.equal(mark.uses.filter(r=>r.kind==='inline').length,1)
  assert.equal(system.stats.unresolved,0)
})

test('dynamic or incomplete sources do not execute, invent variants or retain CSS text and prop payloads',t=>{
  const system=fixture(t,{
    'theme.css':'a{color:',
    'broken.tsx':'<div',
    'Document.vue':'<script>throw Error()</script>',
    'Widget.tsx':`type Props={text:'Sensitive'|'Title',variant?:'primary'|'secret_hidden'|'private-key'|'private message'}
      export const Widget=(p:Props)=> <button className={p.text} aria-label="Sensitive">{p.text}</button>`,
    'Call.tsx':`import {Widget} from './Widget'
      export const Call=()=> <Widget variant="Arbitrary" text="Sensitive" className="Sensitive-class bg-[url(never-retain)]"/>`
  })
  assert.equal(system.scripts.errors.length,1)
  assert.equal(system.css.errors.length,1)
  assert.deepEqual(system.coverage.unsupported,['Document.vue'])
  assert.equal(system.stats.variants,1)
  assert.equal(system.scripts.dynamicClasses,1)
  assert.doesNotMatch(JSON.stringify(system)+systemMarkdown(system),/Sensitive|Arbitrary|never-retain|secret_hidden|private-key|private message/)
})

test('long cross-file alias chains do not exhaust the call stack or truncate individual edges',()=>{
  const n=15000,css=Array.from({length:n},(_,i)=>'--a'+i+':var(--a'+(i+1)+');').join('')
  const snapshot={engine:'test',sourceDigest:'d'.repeat(64),nodes:[],edges:[]} as unknown as ReturnType<typeof scanProduct>
  const system=extractSystem(new Map([['map.css',':root{'+css+'--a'+n+':var(--a0)}']]),snapshot)
  assert.equal(system.cycles[0].length,n+1)
  assert.equal(system.stats.aliases,n+1)
  assert.equal(system.stats.unresolved,0)
})

test('an ambiguous theme name cannot prove utility usage and arbitrary references stay attached to their declaration',t=>{
  const system=fixture(t,{
    'tokens.css':'@theme {--color-small:#000;--text-small:14px;--ink:#abc}',
    'Page.tsx':`export const Page=()=> <div className="md:text-small hover:text-[color:var(--ink)]" />`
  })
  assert.equal(system.tailwind.ambiguous,1)
  assert.equal(system.tailwind.mapped,0)
  assert.equal(system.tailwind.arbitrary,1)
  assert.deepEqual(system.tokens.find(t=>t.name==='--ink')!.uses.map(site=>site.file),['Page.tsx'])
  assert.ok(system.tokens.filter(t=>t.name!=='--ink').every(t=>t.uses.length===0))
})
