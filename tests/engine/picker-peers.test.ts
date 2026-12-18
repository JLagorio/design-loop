import assert from 'node:assert/strict'
import {test} from 'node:test'
import {pickerPeers} from '../../packages/frontend/picker-peers.js'

const simple = `export function Edit() {
  return <div role="dialog">
    <Input value={query} onChange={update} placeholder="Private copy"
      onKeyDown={event => { if (event.key === 'Enter') link(matches[0]) }}/>
    {matches.map(item => <button onClick={() => link(item)}>{item.label}</button>)}
  </div>
}`
const composite = `function Search() {
  const move = event => {
    switch (event.key) {
      case 'ArrowDown': return next()
      case 'ArrowUp': return previous()
      case 'Enter': if (query === '') return; choose(rows[active])
    }
  }
  return <Popover role="dialog">
    <Input onChange={update} ariaActivedescendant={activeId} onKeyDown={move}/>
    <div role="listbox">{rows.map(r => <button role="option" id={r.id} onClick={() => choose(r)}/>)}</div>
  </Popover>
}`
const shared = `export const Picker = () => <>
  <button onClick={open}>Open</button>
  {shown && <Popover>
    <input type="search" onChange={change}/>
    {options.map(o => <button onClick={() => onPick(o)}>{o.name}</button>)}
  </Popover>}
</>`

test('compares linked key handlers, keeps an independent reusable picker and reports locations only',()=>{
  const files = new Map([['edit.tsx',simple],['search.tsx',composite],['ui/Picker.tsx',shared]])
  const peers = pickerPeers(files,'edit.tsx')
  assert.deepEqual(peers,pickerPeers(new Map([...files].reverse()),'edit.tsx'))
  const interaction = peers.find(p=>p.rule==='picker-interaction')!
  assert.deepEqual(interaction.sites,[{file:'edit.tsx',line:3},{file:'search.tsx',line:10}])
  assert.match(interaction.observation,/Enter/)
  assert.match(interaction.observation,/arrow/i)
  assert.match(interaction.observation,/active/i)
  assert.match(interaction.check,/empty/i)
  assert.match(interaction.exception,/navigat/i)
  assert.deepEqual(peers.find(p=>p.rule==='picker-reuse')?.sites,
    [{file:'edit.tsx',line:3},{file:'ui/Picker.tsx',line:4}])
  assert.doesNotMatch(JSON.stringify(peers),/matches|Private copy|activeId|onPick|<Input/)
})

test('compares a triggered filter with a different picker definition when neither binds Enter',()=>{
  const files = new Map([
    ['ui/Picker.tsx',shared],
    ['flags.jsx',`export function Flags() {
      return <><button onClick={toggle}/>{visible && <dialog>
        <input type="search" value={query} onChange={change}/>
        {flags.map(flag => <input type="checkbox" onChange={() => toggleFlag(flag)}/>)}
      </dialog>}</>
    }`],
  ])
  const peers = pickerPeers(files,'flags.jsx')
  assert.deepEqual(peers.map(p=>p.rule),['picker-reuse'])
  assert.deepEqual(peers[0].sites,[{file:'flags.jsx',line:3},{file:'ui/Picker.tsx',line:4}])
  assert.equal(pickerPeers(files,'ui/Picker.tsx')[0].sites[0].file,'ui/Picker.tsx')
})

test('recognizes explicit textbox and listbox markup without picker naming or an overlay',()=>{
  const files = new Map([
    ['a.tsx',`const Choose = () => <>
      <input role="combobox" aria-controls="letters" onKeyDown={e => e.key === 'Enter' && ok()}/>
      <ul id="letters" role="listbox"><li role="option">A</li></ul>
    </>`],
    ['b.tsx',composite],
  ])
  assert.equal(pickerPeers(files,'a.tsx')[0].rule,'picker-interaction')
})

test('keeps additional picker locations, ranking exported candidates ahead of local implementations',()=>{
  const files = new Map([
    ['edit.tsx',simple], ['a.tsx',simple], ['ui/Picker.tsx',shared], ['search.tsx',composite],
    ['b.tsx',`const Compare = () => <><div role="textbox" contentEditable/>
      <ul role="listbox"><li role="option"/></ul></>`],
  ])
  const peers=pickerPeers(files,'edit.tsx')
  const reuse=peers.find(p=>p.rule==='picker-reuse')!
  assert.deepEqual(reuse.sites.map(s=>s.file),['edit.tsx','ui/Picker.tsx','a.tsx','b.tsx'])
  assert.equal(peers.find(p=>p.rule==='picker-interaction')?.sites[1].file,'search.tsx')
})

test('compares a listbox button to a textbox only as a qualified alternative',()=>{
  const button=`export const Dropdown = () => <span>
    <button aria-haspopup="listbox" onClick={open}/>
    {show && <Popover role="listbox"><button role="option" onClick={select}/></Popover>}
  </span>`
  const files=new Map([
    ['ui/Dropdown.tsx',button], ['search.tsx',composite], ['edit.tsx',simple],
  ])
  const [alternative]=pickerPeers(files,'ui/Dropdown.tsx')
  assert.equal(alternative.rule,'picker-alternative')
  assert.deepEqual(alternative.sites,[{file:'ui/Dropdown.tsx',line:2},{file:'search.tsx',line:10}])
  assert.match(alternative.exception,/typ|text/i)
  assert.equal(pickerPeers(files,'search.tsx').some(f=>f.rule==='picker-alternative'),false)
  files.delete('edit.tsx')
  assert.equal(pickerPeers(files,'search.tsx')[0].rule,'picker-alternative')
  files.set('local.tsx',button)
  assert.deepEqual(pickerPeers(files,'ui/Dropdown.tsx').map(f=>f.rule),['picker-reuse'])
})

test('an unrelated rename field does not take over a nested listbox button or contribute its shortcuts',()=>{
  const button=`<button aria-haspopup="listbox" onClick={open}/>
    <ul role="listbox" id="letters"><li role="option">A</li></ul>`
  const files=new Map([
    ['rename.tsx',`function Edit(){return <>
      <input value={name} onChange={rename} onKeyDown={e=>e.key==='Enter' && save()}/>
      <span>${button}</span></>}`],
    ['menu.tsx',`function Choose(){return <span>${button}</span>}`],
    ['search.tsx',composite],
  ])
  const peers=pickerPeers(files,'rename.tsx')
  assert.deepEqual(peers.map(p=>p.rule),['picker-reuse'])
  assert.deepEqual(peers[0].sites,[{file:'rename.tsx',line:3},{file:'menu.tsx',line:1}])
  files.set('rename.tsx',`function Edit(){return <>
    <input value={name} onChange={rename}/>
    <input role="combobox" aria-controls="letters" onChange={search}/>
    ${button}</>}`)
  const [interaction]=pickerPeers(files,'rename.tsx')
  assert.equal(interaction.rule,'picker-interaction')
  assert.deepEqual(interaction.sites,[{file:'rename.tsx',line:3},{file:'search.tsx',line:10}])
})

test('follows bound useCallback key handlers without counting dependencies or other callbacks',()=>{
  const view=(handler:string)=>`function Lookup(){
    const unused=useCallback(e=>{if(e.key==='ArrowDown') next()},[])
    const move=${handler}
    return <><input role="combobox" onKeyDown={move}/>
      <ul role="listbox"><li role="option">A</li></ul></>
  }`
  const enter="e=>{if(e.key==='Enter') save()}"
  const files=new Map([['direct.tsx',view(enter)],['memo.tsx',view(`useCallback(${enter},[])`)]])
  assert.deepEqual(pickerPeers(files,'memo.tsx').map(p=>p.rule),['picker-reuse'])
  files.set('memo.tsx',view(`React.useCallback(${enter},[event.key==='ArrowDown'])`))
  assert.deepEqual(pickerPeers(files,'memo.tsx').map(p=>p.rule),['picker-reuse'])
  files.set('memo.tsx',view("useCallback(e=>{if(e.key==='ArrowUp') prev()},[])"))
  const [interaction]=pickerPeers(files,'memo.tsx')
  assert.equal(interaction.rule,'picker-interaction')
  assert.match(interaction.observation,/arrow keys.*Enter/i)
})

test('rejects delegates, names alone, unrelated actions, disconnected controls and unparseable files',()=>{
  const files = new Map([
    ['edit.tsx',simple],
    ['ui/Picker.tsx','export const Picker = () => <SharedPicker onPick={save}/>'],
    ['ui/OtherPicker.tsx','export const OtherPicker = () => <input type="search"/>'],
    ['menu.tsx',`function Actions(){return <div role="menu">
      <input type="search" onChange={filter}/>
      {items.map(x => <button role="menuitem" onClick={() => x.run()}/>)}
    </div>}`],
    ['form.jsx',`const Rename = () => <dialog>
      <input onChange={edit} onKeyDown={e => e.key === 'Enter' && save()}/>
      {users.map(x => <button onClick={() => remove(x)}/>)}
    </dialog>`],
    ['steps.jsx',`const Editor = () => <dialog>
      {writing && <input value={instructions} onChange={edit} onKeyDown={e => e.key === 'Enter' && run()}/>}
      {!writing && choices.map(x => <button onClick={() => toggle(x.id)}/>)}
    </dialog>`],
    ['disjoint.tsx',`function Controls(){return <>
      <input role="combobox" aria-controls="other"/>
      <div role="listbox" id="different"><button role="option"/></div></>}`],
    ['page.tsx',`function A(){return <input role="combobox"/>}
      function B(){return <ul role="listbox"><li role="option"/></ul>}`],
    ['broken.tsx','function Picker() { return <input role="combobox"'],
  ])
  for (const target of [...files.keys(),'gone.tsx']) assert.deepEqual(pickerPeers(files,target),[])
})
