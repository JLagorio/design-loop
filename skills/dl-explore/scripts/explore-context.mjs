import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const engine = fileURLToPath(new URL('../../design-loop/scripts/engine.mjs', import.meta.url))
const { values } = parseArgs({
  options: {
    root: { type: 'string' },
    target: { type: 'string' },
    query: { type: 'string' },
    context: { type: 'string' }
  }
})

function canonicalRoot(input) {
  const dir = resolve(input || process.cwd())
  if (!lstatSync(dir).isDirectory()) throw new Error('Expected a directory root')
  return realpathSync(dir)
}

function runEngine(args) {
  try {
    const out = execFileSync(process.execPath, [engine, ...args, '--json'], { encoding: 'utf8', timeout: 15000 })
    return JSON.parse(out)
  } catch {
    return null
  }
}

const root = canonicalRoot(values.root)
const decisionsArgs = ['decisions', '--root', root]
if (values.query) decisionsArgs.push('--query', values.query)
if (values.target) decisionsArgs.push('--target', values.target)
if (values.context) decisionsArgs.push('--context', values.context)

const decisions = runEngine(decisionsArgs) ?? { ok: false, counts: { active: 0, stale: 0, retired: 0 } }
const peersReport = values.target
  ? runEngine(['peers', '--target', values.target, '--root', root])
  : null

let workShapes = []
if (existsSync(`${root}/.design-loop/audits/baseline.json`)) {
  const partnerReport = runEngine(['partner', '--root', root, '--next', '3'])
  if (Array.isArray(partnerReport?.workShapes)) {
    workShapes = partnerReport.workShapes.map(w => ({
      id: w.id,
      columnSite: w.columnSite,
      rowSite: w.rowSite,
      question: w.question
    }))
  }
}

console.log(JSON.stringify({
  ok: true,
  decisions: decisions.decisions ?? decisions.active ?? [],
  decisionCounts: decisions.counts ?? null,
  workShapes,
  peerFindings: peersReport?.findings?.map(f => ({
    rule: f.rule,
    sites: f.sites,
    observation: f.observation
  })) ?? []
}, null, 2))

