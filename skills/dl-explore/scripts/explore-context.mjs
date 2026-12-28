import { existsSync, lstatSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { engineJson } from '../../design-loop/scripts/engine-json.mjs'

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

const root = canonicalRoot(values.root)
const decisionsArgs = ['decisions', '--root', root]
if (values.query) decisionsArgs.push('--query', values.query)
if (values.target) decisionsArgs.push('--target', values.target)
if (values.context) decisionsArgs.push('--context', values.context)

const hasBaseline = existsSync(`${root}/.design-loop/audits/baseline.json`)
const [decisions, peers, partner] = await Promise.all([
  engineJson(decisionsArgs),
  values.target ? engineJson(['peers', '--target', values.target, '--root', root]) : { value: null },
  hasBaseline ? engineJson(['partner', '--root', root, '--next', '3']) : { value: null }
])

// null marks a section that could not be read. An empty list means it was
// read and holds nothing.
const issues = []
if (decisions.error) issues.push(`decisions were not read: ${decisions.error}`)
if (peers.error) issues.push(`peer check did not run: ${peers.error}`)
if (partner.error) issues.push(`work shapes were not read: ${partner.error}`)

console.log(JSON.stringify({
  ok: issues.length === 0,
  issues,
  decisions: decisions.error ? null : (decisions.value.decisions ?? decisions.value.active ?? []),
  decisionCounts: decisions.value?.counts ?? null,
  workShapes: partner.error ? null : (partner.value?.workShapes ?? []).map(w => ({
    id: w.id,
    columnSite: w.columnSite,
    rowSite: w.rowSite,
    question: w.question
  })),
  peerFindings: peers.error ? null : (peers.value?.findings ?? []).map(f => ({
    rule: f.rule,
    sites: f.sites,
    observation: f.observation
  }))
}, null, 2))

if (issues.length) process.exitCode = 1

