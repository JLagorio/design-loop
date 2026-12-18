// Run the installed engine against an existing project, away from the host's empty workspace.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { statSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'
import manifest from '../../plugin.json' with {type:'json'}

const engine = process.argv[2]
assert.ok(isAbsolute(engine), 'Pass the absolute installed engine path')
const app = mkdtempSync(join(tmpdir(), 'design-loop-init-'))
try {
  const guide = join(dirname(engine), 'guide.mjs')
  const discussion = execFileSync(process.execPath, [guide, 'compare', 'strategy', 'plan'], {
    cwd:app, encoding:'utf8', timeout:10000
  })
  assert.match(discussion, /^Mode: discussion/)
  assert.deepEqual([...discussion.matchAll(/^--- references\/(.+)\.md ---$/gm)].map(m => m[1]),
    ['investigate','peers','product','compare','strategy','plan'])
  const repair = execFileSync(process.execPath, [guide, '--fix'], {cwd:app, encoding:'utf8', timeout:10000})
  assert.match(repair, /references\/diagnose\.md[\s\S]*references\/delivery\.md/)
  console.log('PASS · Installed discussion and repair procedures load outside the checkout')
  mkdirSync(join(app, 'ui'))
  writeFileSync(join(app, 'ui/Button.tsx'), 'export const Button = props => <button {...props}/>')
  writeFileSync(join(app, 'Checkout.tsx'), `import { Button } from './ui/Button'
export function Checkout() {
  return <form><Button>Cancel</Button>
    <button className="rounded bg-blue-500 px-4">Save</button>
  </form>
}`)
  mkdirSync(join(app,'src/features/history'),{recursive:true})
  writeFileSync(join(app,'src/features/history/History.css'),'.history:focus { outline: none }')
  const peers = JSON.parse(execFileSync(process.execPath,[engine,'peers','--target','Checkout.tsx','--root',app,'--json'],{encoding:'utf8'}))
  assert.ok(peers.findings.some(f=>f.sites.some(s=>s.file==='ui/Button.tsx')))
  assert.match(discussion,/peers --target/)
  console.log('PASS · Installed planning exposes the corresponding shared control')
  const gallery = execFileSync(process.execPath,[guide,'storybook'],{cwd:app, encoding:'utf8', timeout:10000})
  assert.match(gallery,/^Mode: storybook-setup/)
  const args = [engine,'storybook','--setup','--root',app]
  const compact = execFileSync(process.execPath,args,{encoding:'utf8',timeout:10000})
  assert.match(compact,/Dispatch foundation/)
  assert.match(compact,/Independent review · unplanned/)
  assert.ok(compact.length < 3000)
  const strict = spawnSync(process.execPath,[...args,'--require-complete','--json'],{encoding:'utf8',timeout:10000})
  assert.equal(strict.status,1, strict.stderr)
  const {setup} = JSON.parse(strict.stdout)
  assert.equal(setup.complete,false)
  assert.equal(setup.dispatch.length,3)
  assert.equal(setup.counts.targets,2)
  console.log('PASS · Installed Storybook setup requires discovery and coverage before completion')
  const records = join(app, '.design-loop')
  mkdirSync(records)
  writeFileSync(join(records,'config.toml'),'version = 1\n[analysis]\nmaxFiles = 1\nmaxBytes = 128\n')
  const notes = {'PRODUCT.md':'# Existing product decisions\n', 'DESIGN.md':'# Existing design decisions\n'}
  for (const [file, text] of Object.entries(notes)) writeFileSync(join(records, file), text)

  const result = JSON.parse(execFileSync(process.execPath, [engine, 'init', '--root', app, '--json'], {
    encoding:'utf8', timeout:30000
  }))
  assert.equal(result.engine, manifest.version)
  assert.ok(result.stats.components.reuseCandidates > 0, 'Expected a reuse candidate in Checkout')
  assert.ok(result.findings.some(f => f.rule && f.file === 'Checkout.tsx'), 'Missing Checkout finding')
  assert.equal(result.coverageDetail.batches.length,3)
  assert.equal(result.coverageDetail.scannedFiles,3)
  assert.ok(result.coverageDetail.batches.some(b=>b.oversized))
  assert.equal(result.saved.files.length,33+result.areas.length)
  const survey = JSON.parse(execFileSync(process.execPath,[engine,'survey','--root',app,'--json'],{encoding:'utf8',timeout:30000}))
  assert.equal(survey.state,'current')
  assert.equal(survey.counts.pending,result.areas.length)
  assert.equal(survey.counts['source-checked'],0)
  const report = result.saved.report
  assert.equal(report,'.design-loop/reports/baseline.html')
  assert.ok(new Set(result.top.map(f=>f.area)).size >= 2)
  const expected = [
    ...['PRODUCT','DESIGN','DOMAIN','ARCHITECTURE','NAVIGATION','WORKFLOWS'].map(name=>name+'.md'),
    ...['application-graph','component-registry','route-registry','dependency-map'].map(name=>'intelligence/'+name+'.json'),
    ...['tokens','components','patterns','inconsistencies'].map(name=>'design-system/'+name+'.json'),
    ...['inventory','coverage','gaps'].map(name=>'storybook/'+name+'.json'),
    'state.sqlite','design-system/catalog.json','storybook/plan.json','reports/baseline.html','reports/current/PRODUCT.md','reports/current/WORKFLOWS.md',
    'intelligence/workflow-traces.json','backlog/recurrence.json'
  ]
  for (const path of expected) assert.ok(statSync(join(records,path)).size>0,path)
  for (const folder of ['audits','reviews','decisions','knowledge','backlog'])
    assert.ok(statSync(join(records,folder)).isDirectory(),folder)
  assert.match(readFileSync(join(records,'state.sqlite')).subarray(0,15).toString(),/^SQLite format 3$/)
  assert.ok(!isAbsolute(report) && !report.split(/[\\/]/).includes('..'), 'Expected a project-relative report')
  assert.match(readFileSync(join(app, report), 'utf8'), /<html\b/i)
  for (const [file, text] of Object.entries(notes)) assert.equal(readFileSync(join(records, file), 'utf8'), text)
  console.log('PASS · Installed init verified cross-batch product maps, distinct areas, custom control and existing notes')
} finally {
  rmSync(app, {recursive:true, force:true})
}
