import { lstatSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { engineJson } from '../../design-loop/scripts/engine-json.mjs'

const { values } = parseArgs({
  options: {
    root: { type: 'string' },
    target: { type: 'string' }
  }
})

function canonicalRoot(input) {
  const dir = resolve(input || process.cwd())
  if (!lstatSync(dir).isDirectory()) throw new Error('Expected a directory root')
  return realpathSync(dir)
}

const root = canonicalRoot(values.root)
const [design, peers] = await Promise.all([
  engineJson(['design', '--root', root]),
  values.target ? engineJson(['peers', '--target', values.target, '--root', root]) : { value: null }
])

// A failed check has no count. Reporting 0 would read as a clean result.
const issues = []
if (design.error) issues.push(`design check did not run: ${design.error}`)
if (peers.error) issues.push(`peer check did not run: ${peers.error}`)
const counted = (check, list) => (check.error ? null : list.length)

const findings = design.value?.findings ?? []
const peerFindings = peers.value?.findings ?? []
const focusIssues = findings.filter(f => f.rule === 'design.focus')
const contrastIssues = findings.filter(f => f.rule === 'design.contrast')
const tokenDrift = findings.filter(f => f.rule === 'design.spacing-drift' || f.rule === 'design.type-drift' || f.rule === 'design.radius-drift' || f.rule === 'design.raw-color')
const workflowPeerDrift = peerFindings.filter(f => ['filter-reset-on-close', 'teammate-picker-drift', 'work-shape-matrix', 'shared-control-bypass'].includes(f.rule))

const ok = issues.length === 0 && focusIssues.length === 0 && contrastIssues.length === 0 && !workflowPeerDrift.some(f => f.rule === 'filter-reset-on-close')

console.log(JSON.stringify({
  ok,
  issues,
  tokensCount: design.error ? null : (design.value.tokens?.length ?? 0),
  counts: {
    focusIssues: counted(design, focusIssues),
    contrastIssues: counted(design, contrastIssues),
    tokenDrift: counted(design, tokenDrift),
    workflowPeerDrift: counted(peers, workflowPeerDrift)
  },
  focusIssues,
  contrastIssues,
  workflowPeerDrift: workflowPeerDrift.map(f => ({
    rule: f.rule,
    sites: f.sites,
    observation: f.observation
  }))
}, null, 2))

if (issues.length) process.exitCode = 1

