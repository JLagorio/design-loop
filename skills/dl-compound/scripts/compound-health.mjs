import { execFileSync } from 'node:child_process'
import { lstatSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const engine = fileURLToPath(new URL('../../design-loop/scripts/engine.mjs', import.meta.url))
const { values } = parseArgs({
  options: {
    root: { type: 'string' },
    query: { type: 'string' },
    target: { type: 'string' },
    context: { type: 'string' }
  }
})

function canonicalRoot(input) {
  const dir = resolve(input || process.cwd())
  if (!lstatSync(dir).isDirectory()) throw new Error('Expected a directory root')
  return realpathSync(dir)
}

const root = canonicalRoot(values.root)
const listOut = JSON.parse(
  execFileSync(process.execPath, [engine, 'decisions', '--root', root, '--json'], { encoding: 'utf8', timeout: 15000 })
)

let evalOut = null
if (values.query || values.target || values.context) {
  const evalArgs = [engine, 'decisions', '--root', root, '--json']
  if (values.query) evalArgs.push('--query', values.query)
  if (values.target) evalArgs.push('--target', values.target)
  if (values.context) evalArgs.push('--context', values.context)
  evalOut = JSON.parse(execFileSync(process.execPath, evalArgs, { encoding: 'utf8', timeout: 15000 }))
}

const staleIds = (listOut.stale ?? []).map(d => d.id)
console.log(JSON.stringify({
  ok: staleIds.length === 0,
  counts: listOut.counts,
  staleIds,
  activeIds: (listOut.active ?? []).map(d => d.id),
  retiredIds: (listOut.retired ?? []).map(d => d.id),
  evaluation: evalOut ? { counts: evalOut.counts, decisions: evalOut.decisions } : null
}, null, 2))

