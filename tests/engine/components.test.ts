import { strict as assert } from 'node:assert'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { analyze } from '../../packages/discovery/index.js'
import { analyzeComponents } from '../../packages/frontend/components.js'

function inspect(t: TestContext, sources: Record<string,string>) {
  const root = mkdtempSync(join(tmpdir(), 'components-'))
  t.after(() => rmSync(root, {recursive:true, force:true}))
  for (const [file, source] of Object.entries(sources)) {
    mkdirSync(dirname(join(root, file)), {recursive:true})
    writeFileSync(join(root, file), source)
  }
  const graph = analyze(root)
  const files = Object.entries(sources)
  const result = analyzeComponents(new Map(files), graph)
  assert.deepEqual(result, analyzeComponents(new Map(files.reverse()), graph))
  return result
}

const button = '<button className="rounded-md bg-private-marker px-4">Sensitive copy</button>'

test('references the rendered implementation through a barrel, skips its own markup and delegating wrappers', t => {
  const result = inspect(t, {
    'kit/base.tsx': 'export const Button = () => ' + button,
    'kit/index.ts': 'export {Button as Action} from "./base"',
    'wrappers.tsx': 'import {Action as Submit} from "./kit"\nexport const SaveButton = () => <Submit/>',
    'editor.tsx': 'export const Editor = () => <form>\n' + button + '</form>',
    'settings.tsx': 'export function ApplyButton(){ return <button style={{color: ink, borderRadius: 2}}/> }',
    'x.stories.tsx': 'export const Preview = () => ' + button,
    '__tests__/page.tsx': 'export const Page = () => ' + button,
  })
  assert.equal(result.stats.nativeControls, 3)
  assert.equal(result.stats.sharedControls, 1)
  assert.equal(result.stats.reuseCandidates, 2)
  assert.deepEqual(result.findings.map(f => [f.rule, f.file, f.line]), [
    ['shared-control-bypass', 'editor.tsx', 2], ['competing-control', 'settings.tsx', 1]
  ])
  for (const f of result.findings) assert.deepEqual(f.related?.[0], {file:'kit/base.tsx', line:1})
  assert.doesNotMatch(JSON.stringify(result), /private-marker|Sensitive copy|borderRadius|<button/)
})

test('uses rendered package aliases and namespace imports within the current app only', t => {
  const r = inspect(t, {
    'apps/a/kit.tsx': 'import {Button as Apply} from "@/components/ui/button"; export const A = () => <Apply/>',
    'apps/a/app.tsx': 'export const A = () => ' + button,
    'apps/b/kit.tsx': 'import * as UI from "@mui/material"; export const B = () => <UI.Button/>',
    'apps/b/app.tsx': 'export const B = () => ' + button,
    'apps/c/app.tsx': 'import {Button} from "@acme/ui"; export const C = () => ' + button,
    'apps/d/app.tsx': 'import type {Button} from "@acme/ui"; export const D = () => ' + button,
  })
  assert.deepEqual(r.findings.map(f => f.file), ['apps/a/app.tsx', 'apps/b/app.tsx'])
})

test('preserves plain controls, layout tweaks, unrelated input types and a one-off', t => {
  const r = inspect(t, {
    'components/ui/Input.tsx':'export const Input = () => <input className="rounded bg-red-500"/>',
    'form.tsx':`export const Form = () => <>
      <input type="file" className="rounded bg-red-500"/>
      <input type="checkbox" className="rounded bg-red-500"/>
      <input type={kind} className="rounded bg-red-500"/>
      <input className="w-full mx-2 mt-4"/><input/>
      ${button}
    </>`,
    'example.test.tsx':'export const Demo = () => ' + button,
  })
  assert.deepEqual(r.findings, [])
})

test('groups repeated controls and substantial JSX without exporting any styling or copy', t => {
  const pattern = '<article className="sensitive-marker"><h3>Confidential</h3><p>{title}</p></article>'
  const page = 'export const Page = () => <>' + button + pattern + '</>'
  const r = inspect(t, {'a.jsx':page, 'b.jsx':page, 'c.jsx':page})
  assert.deepEqual(r.findings.map(f => f.rule), ['repeated-control','repeated-jsx'])
  for (const f of r.findings) assert.equal(f.related?.length, 2)
  assert.doesNotMatch(JSON.stringify(r), /sensitive-marker|Confidential|private-marker|Sensitive copy/)
})

test('reports syntax limits, never includes parser messages or file contents', t => {
  const r = inspect(t, {'bad.tsx':'const privateMarker = <bad'})
  assert.ok(r.limits.length)
  assert.doesNotMatch(JSON.stringify(r), /privateMarker|<bad/)
})

test('distinguishes hand-built variants from delegation and compares static class helper arguments', t => {
  const r = inspect(t, {
    'src/ui/Button.tsx':'export const Button = () => ' + button,
    'src/components/Button.tsx':'import css from "./b.module.css"; export const Button = () => <button className={css.submit}/>',
    'src/components/Submit.tsx':'import {Button} from "../ui/Button"; export const Submit = () => <Button/>',
    'src/cart.tsx':'export const Checkout = () => <button className={cn("rounded bg-red-600", extra)}/>',
  })
  assert.deepEqual(r.findings.map(f => f.rule), ['shared-control-bypass','competing-control'])
  for (const f of r.findings) assert.equal(f.related?.[0].file, 'src/ui/Button.tsx')
})

test('retains every component finding across large screens', t => {
  const r = inspect(t, {
    'ui/Button.tsx': 'export const Button = () => <button/>',
    'src/screen.tsx': 'export const Screen = () => <>' + button.repeat(300) + '</>',
  })
  assert.equal(r.stats.reuseCandidates, 300)
  assert.equal(r.findings.length, 300)
  assert.deepEqual(r.limits, [])
})

test('different local styled control implementations merit review even before a shared component exists', t => {
  const r = inspect(t, {
    'a.tsx': 'export function DownloadButton(){return ' + button + '}',
    'b.tsx': 'export const SignInButton = () => <button className="border rounded"/>',
    'c.tsx': 'export const SendButton = () => <SignInButton/>',
  })
  assert.equal(r.stats.competingControls, 2)
  assert.equal(r.stats.sharedControls, 0)
  assert.deepEqual(r.findings.map(f => [f.rule,f.file,f.related?.[0].file]), [['competing-control','a.tsx','b.tsx']])
})

test('avoids inferring an exact repeat from a partially computed style or same-file repetition', t => {
  const dynamic = 'export const Page = () => <button style={{color: ink, padding: 4}}/>'
  const r = inspect(t, {
    'a.tsx': dynamic, 'b.tsx':dynamic,
    'c.tsx':'export const Screen = () => <>' + button.repeat(4) + '</>',
  })
  assert.deepEqual(r.findings, [])
})

test('a private helper rendered in its own component file is unavailable to other features', t => {
  const r = inspect(t, {
    'features/orders/components/Invoice.tsx': `function Button(){ return <button className="rounded bg-blue-400"/> }
      export const Invoice = () => <Button/>`,
    'features/users/Profile.tsx':'export const Profile = () => ' + button,
  })
  assert.equal(r.stats.sharedControls, 0)
  assert.deepEqual(r.findings, [])
})

test('a public implementation in a shared directory can be suggested before adoption', t => {
  const r = inspect(t, {
    'src/components/actions.tsx': 'function Button(){return <button/>}\nexport {Button as Action}',
    'features/users/Profile.tsx':'export const Profile = () => ' + button,
  })
  assert.equal(r.stats.sharedControls, 1)
  assert.deepEqual(r.findings.map(f => [f.rule, f.file, f.related?.[0].file]), [
    ['shared-control-bypass', 'features/users/Profile.tsx', 'src/components/actions.tsx']
  ])
})

test('a resolved shared provider is scoped to its own workspace and consumers', t => {
  const result = inspect(t, {
    'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@kit/*': ['libs/design/ui/*'] } } }),
    'libs/design/ui/Button.tsx': 'export const Button = () => <button/>',
    'clients/a/Toolbar.tsx': 'import { Button as Apply } from "@kit/Button"; export const Toolbar = () => <Apply/>',
    'clients/a/Editor.tsx': 'export const Editor = () => ' + button,
    'clients/b/Editor.tsx': 'export const Editor = () => ' + button,
  })
  assert.deepEqual(result.findings.map(f => [f.file, f.related?.[0].file]), [
    ['clients/a/Editor.tsx', 'libs/design/ui/Button.tsx']
  ])
})

test('compares custom dialog overlays with a shared provider without inferring a focus defect', t => {
  const overlay = '<div className="absolute inset-0 z-30 bg-black/50"><div><button onClick={dismiss}>Private copy</button></div></div>'
  const result = inspect(t, {
    'apps/a/ui/Dialog.tsx': 'export const Dialog = () => ' + overlay,
    'apps/a/Edit.tsx': 'export function EditDialog(){return (\n' + overlay + ')}',
    'apps/a/Save.tsx': 'export const SaveModal = () => <section style={{position:"fixed",inset:0,background:"var(--private)"}}><form onSubmit={save}/></section>',
    'apps/a/Busy.tsx': 'export const Busy = () => ' + overlay,
    'apps/a/Empty.tsx': 'export const EmptyModal = () => <div className="fixed inset-0 bg-black/50"><p/></div>',
    'apps/a/Page.tsx': 'export const PageDialog = () => <div className="bg-black/50"><button onClick={exit}/></div>',
    'apps/a/Wrap.tsx': 'import {Dialog as Shell} from "./ui/Dialog"; export const WrapDialog = () => ' +
      overlay.replace('<div>', '<Shell>').replace('</div>', '</Shell>'),
    'apps/a/Headless.tsx': 'export const HeadlessDialog = () => ' +
      overlay.replace('<div>', '<Dialog.Root>').replace('</div>', '</Dialog.Root>'),
    'apps/a/Inactive.tsx': 'export const InactiveDialog = () => ' + overlay.replace('dismiss','null'),
    'apps/b/Pay.tsx': 'export const PayDialog = () => ' + overlay,
    'apps/a/Demo.stories.tsx': 'export const DemoDialog = () => ' + overlay,
  })
  assert.deepEqual(result.findings.map(f=>[f.file,f.line]), [['apps/a/Edit.tsx',2],['apps/a/Save.tsx',1]])
  assert.equal(result.stats.nativeControls,8)
  assert.equal(result.stats.reuseCandidates,2)
  assert.equal(result.stats.competingControls,2)
  for (const f of result.findings) {
    assert.equal(f.rule,'competing-control')
    assert.deepEqual(f.related,[{file:'apps/a/ui/Dialog.tsx',line:1}])
    assert.match(f.action,/Escape.*focus/)
  }
  assert.doesNotMatch(JSON.stringify(result),/Private copy|--private|bg-black/)
})
