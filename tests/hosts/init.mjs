// Run the installed engine against an existing project, away from the host's empty workspace.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import manifest from '../../plugin.json' with {type:'json'}

const engine = process.argv[2]
assert.ok(isAbsolute(engine), 'Pass the absolute installed engine path')
const app = mkdtempSync(join(tmpdir(), 'design-loop-init-'))
try {
  mkdirSync(join(app, 'ui'))
  writeFileSync(join(app, 'ui/Button.tsx'), 'export const Button = props => <button {...props}/>')
  writeFileSync(join(app, 'Checkout.tsx'), `import { Button } from './ui/Button'
export function Checkout() {
  return <form><Button>Cancel</Button>
    <button className="rounded bg-blue-500 px-4">Save</button>
  </form>
}`)
  const records = join(app, '.design-loop')
  mkdirSync(records)
  const notes = {'PRODUCT.md':'# Existing product decisions\n', 'DESIGN.md':'# Existing design decisions\n'}
  for (const [file, text] of Object.entries(notes)) writeFileSync(join(records, file), text)

  const result = JSON.parse(execFileSync(process.execPath, [engine, 'init', '--root', app, '--json'], {
    encoding:'utf8', timeout:30000
  }))
  assert.equal(result.engine, manifest.version)
  assert.ok(result.stats.components.reuseCandidates > 0, 'Expected a reuse candidate in Checkout')
  assert.ok(result.findings.some(f => f.rule && f.file === 'Checkout.tsx'), 'Missing Checkout finding')
  const report = result.saved.report
  assert.match(report, /\.html$/i)
  assert.ok(!isAbsolute(report) && !report.split(/[\\/]/).includes('..'), 'Expected a project-relative report')
  assert.match(readFileSync(join(app, report), 'utf8'), /<html\b/i)
  for (const [file, text] of Object.entries(notes)) assert.equal(readFileSync(join(records, file), 'utf8'), text)
  console.log('PASS · Installed init identified a custom control, wrote HTML and preserved existing project notes')
} finally {
  rmSync(app, {recursive:true, force:true})
}
