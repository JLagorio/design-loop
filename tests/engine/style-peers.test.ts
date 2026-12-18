import assert from 'node:assert/strict'
import {test} from 'node:test'
import {stylePeers} from '../../packages/frontend/style-peers.js'

const solid = 'rounded-md border-0 bg-private-marker text-xs text-inverse hover:bg-brand'
const quiet = 'rounded-md border bg-transparent text-sm hover:bg-tint px-2'

test('a shared provider does not hide identical controls across files, including every target site',()=>{
  const files = new Map([
    ['a.tsx','const a = <button className="border rounded-md bg-transparent text-sm px-2 hover:bg-tint">Cancel</button>'],
    ['ui/Button.tsx','export const Button = props => <button {...props}/>'],
    ['z.tsx',`import {Button} from "./ui/Button"
      const actions = <>
        <Button/>
        <button className="${quiet}">Confidential copy</button>
        <button className={'${quiet}'}>Dismiss</button>
      </>`]
  ])
  const peers = stylePeers(files,'z.tsx')
  assert.deepEqual(stylePeers(new Map([...files].reverse()),'z.tsx'),peers)
  assert.deepEqual(peers.map(p=>[p.rule,p.sites]),[['shared-control-style',[
    {file:'z.tsx',line:4},{file:'z.tsx',line:5},{file:'a.tsx',line:1}
  ]]])
  assert.match(peers[0].observation,/button/i)
  assert.doesNotMatch(JSON.stringify(peers),/bg-transparent|Confidential|hover:bg-tint|Dismiss|<button/)
})

test('compares different sizing and disabled styles as one group without erasing the differences',()=>{
  const files = new Map([
    ['panel.tsx',`const actions = <>
      <button type="button" disabled={!ready} className="${solid} px-3 py-1 disabled:opacity-50">Private</button>
      <button type="button" disabled={busy} className="${solid} px-3 py-1 disabled:opacity-50">{label}</button>
    </>`],
    ['form.tsx',`const submit = <button type="button" className="${solid} px-3 py-1">Create</button>`],
    ['picker.jsx',`const apply = <button type="button" className="${solid} px-3 h-7">Apply</button>`],
    ['danger.jsx',`const remove = <button type="button" className="rounded-md border-0 bg-red text-xs text-inverse hover:bg-brand px-3 py-1">Delete</button>`]
  ])
  const peers = stylePeers(files,'panel.tsx')
  assert.deepEqual(peers.map(p=>[p.rule,p.sites]),[['control-style-variation',[
    {file:'panel.tsx',line:2},{file:'panel.tsx',line:3},{file:'form.tsx',line:1},{file:'picker.jsx',line:1}
  ]]])
  assert.match(peers[0].observation,/siz/i)
  assert.match(peers[0].observation,/disabled/i)
  assert.match(peers[0].check,/focus/i)
  assert.ok(peers[0].exception)
  assert.doesNotMatch(JSON.stringify(peers),/Private|private-marker|opacity-50|ready|hover:bg-brand/)
})

test('separates form actions, toggles, icon buttons, roles and unrelated inputs even with identical styling',()=>{
  const files = new Map([
    ['a.tsx',`const action = <button type="button" className="${solid}">Go</button>`],
    ['b.tsx',`const actions = <>
      <button type="submit" className="${solid}">Go</button>
      <button type={kind} className="${solid}">Go</button>
      <button type="button" aria-pressed={active} className="${solid}">Go</button>
      <button type="button" aria-expanded={open} className="${solid}">Go</button>
      <button type="button" aria-label="Go" className="${solid}"><Icon/></button>
      <button type="button" role="tab" className="${solid}">Go</button>
      <button type="button" role={role} className="${solid}">Go</button>
      <input type="button" className="${solid}"/>
      <select className="${solid}"/>
      <div role="button" className="${solid}">Go</div>
    </>`]
  ])
  assert.deepEqual(stylePeers(files,'a.tsx'),[])
})

test('ignores full-screen dismiss layers, partial styles, layout alone and same-file matches',()=>{
  const excluded = `const preview = <>
    <button className="fixed inset-0 ${solid}" aria-label="Dismiss"/>
    <button className="w-full p-2 flex gap-3">Go</button>
    <button className={cn('${solid}',extra)}>Go</button>
    <button className="${solid}" {...props}>Go</button>
    <button className="${solid}" style={{color: ink}}>Go</button>
    <button className={active ? '${solid}' : ''}>Go</button>
  </>`
  const files = new Map([
    ['bad.tsx','const bad=<broken'],
    ['x.tsx',excluded+`;const actions = <><button className="${solid}">A</button><button className="${solid}">B</button></>`],
    ['y.tsx',excluded],
    ['unused.tsx',`const a=<button className="${quiet}">Cancel</button>`],
    ['other.tsx',`const b=<button className="${quiet}">Back</button>`]
  ])
  for (const target of ['x.tsx','bad.tsx','missing.tsx']) assert.deepEqual(stylePeers(files,target),[])
})

test('compares native field peers only for a known matching input type',()=>{
  const files = new Map([
    ['first.jsx',`const field = <input className="${quiet}"/>`],
    ['second.js',`const fields = <>
      <input type="file" className="${quiet}"/>
      <input type="checkbox" className="${quiet}"/>
      <input type={type} className="${quiet}"/>
      <input type="text" className="${quiet}"/>
    </>`]
  ])
  assert.deepEqual(stylePeers(files,'first.jsx').map(p=>p.sites),[
    [{file:'first.jsx',line:1},{file:'second.js',line:5}]
  ])
})

test('preserves the changed style category and rejects changes to focus, hover or a custom class',()=>{
  const files = new Map([
    ['one.tsx',`const a = <button className="${solid} custom px-3">A</button>`],
    ['other.tsx',`const others = <>
      <button className="${solid} custom px-4">B</button>
      <button className="${solid} other px-3">C</button>
      <button className="${solid} custom px-3 focus:ring">D</button>
      <button className="${solid} custom px-3 hover:bg-darker">E</button>
    </>`]
  ])
  const peers = stylePeers(files,'one.tsx')
  assert.deepEqual(peers.map(p=>p.sites),[[{file:'one.tsx',line:1},{file:'other.tsx',line:2}]])
  assert.match(peers[0].observation,/padding/)
  assert.doesNotMatch(peers[0].observation,/sizing|disabled/)
})

test('avoids treating a generic button reset or a positioned scrim as a reusable action',()=>{
  const file = `const actions = <>
    <button className="border-0 bg-transparent">Reset</button>
    <button className="absolute top-0 right-0 bottom-0 left-0 ${solid}" aria-label="Dismiss"/>
  </>`
  assert.deepEqual(stylePeers(new Map([['one.tsx',file],['two.tsx',file]]),'one.tsx'),[])
})

test('keeps exact non-utility control styles and fully literal class helpers without matching dynamic inputs',()=>{
  for (const classes of ['btn btn-primary','button button--primary','py-2 px-3 bg-brand text-white']) {
    const files=new Map([
      ['Primary.tsx',`const view=<button className="${classes}">One</button>`],
      ['Secondary.tsx',`const view=<button className={clsx(${classes.split(' ').map(s=>JSON.stringify(s)).join(',')})}>Two</button>`],
      ['Dynamic.tsx',`const view=<button className={clsx('${classes}', variant)}>Three</button>`],
      ['Submit.tsx',`const view=<button type="submit" className="${classes}">Four</button>`]
    ])
    const matches=stylePeers(files,'Primary.tsx')
    assert.deepEqual(matches.map(m=>m.sites.map(s=>s.file)),[['Primary.tsx','Secondary.tsx']])
  }
})
