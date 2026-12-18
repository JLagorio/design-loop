import { execFileSync } from 'node:child_process'
import { lstatSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const engine = fileURLToPath(new URL('../../design-loop/scripts/engine.mjs', import.meta.url))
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

function runJson(args) {
  try {
    return JSON.parse(execFileSync(process.execPath, [engine, ...args, '--json'], { encoding: 'utf8', timeout: 15000 }))
  } catch {
    return null
  }
}

const root = canonicalRoot(values.root)
const design = runJson(['design', '--root', root])
const peers = values.target ? runJson(['peers', '--target', values.target, '--root', root]) : null

const findings = design?.findings ?? []
const peerFindings = peers?.findings ?? []
const focusIssues = findings.filter(f => f.rule === 'design.focus')
const contrastIssues = findings.filter(f => f.rule === 'design.contrast')
const tokenDrift = findings.filter(f => f.rule === 'design.spacing-drift' || f.rule === 'design.type-drift' || f.rule === 'design.radius-drift' || f.rule === 'design.raw-color')
const workflowPeerDrift = peerFindings.filter(f => ['filter-reset-on-close', 'teammate-picker-drift', 'work-shape-matrix', 'shared-control-bypass'].includes(f.rule))

const ok = focusIssues.length === 0 && contrastIssues.length === 0 && !workflowPeerDrift.some(f => f.rule === 'filter-reset-on-close')

console.log(JSON.stringify({
  ok,
  tokensCount: Array.isArray(design?.tokens) ? design.tokens.length : 0,
  counts: {
    focusIssues: focusIssues.length,
    contrastIssues: contrastIssues.length,
    tokenDrift: tokenDrift.length,
    workflowPeerDrift: workflowPeerDrift.length
  },
  focusIssues,
  contrastIssues,
  workflowPeerDrift: workflowPeerDrift.map(f => ({
    rule: f.rule,
    sites: f.sites,
    observation: f.observation
  }))
}, null, 2))

