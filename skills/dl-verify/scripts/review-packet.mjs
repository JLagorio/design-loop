import { execFileSync } from 'node:child_process'
import { lstatSync, realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const engine = fileURLToPath(new URL('../../design-loop/scripts/engine.mjs', import.meta.url))
const { values } = parseArgs({
  options: {
    root: { type: 'string' },
    input: { type: 'string' },
    write: { type: 'boolean', default: false }
  }
})

function canonicalRoot(input) {
  const dir = resolve(input || process.cwd())
  if (!lstatSync(dir).isDirectory()) throw new Error('Expected a directory root')
  return realpathSync(dir)
}

const root = canonicalRoot(values.root)
const args = [engine, 'review', '--root', root, '--json']
if (values.input) args.push('--input', values.input)
if (values.write) args.push('--write')

let report
try {
  const stdout = execFileSync(process.execPath, args, { encoding: 'utf8', timeout: 15000 })
  report = JSON.parse(stdout)
} catch (err) {
  const out = err?.stdout?.toString?.()
  if (out) {
    report = JSON.parse(out)
  } else {
    throw err
  }
}

console.log(JSON.stringify({
  ok: Boolean(report?.ok),
  state: report?.state ?? 'blocked',
  id: report?.id ?? '',
  task: report?.task ?? '',
  revision: report?.revision ?? '',
  assignments: report?.assignments ?? [],
  packets: (report?.packets ?? []).map(p => ({
    role: p.role,
    reviewer: p.reviewer,
    packetPath: p.packetPath,
    resultPath: p.resultPath,
    evidenceDir: p.evidenceDir
  })),
  issues: report?.issues ?? [],
  written: report?.written ?? []
}, null, 2))

if (report?.ok === false && report?.state !== 'pending') {
  process.exitCode = 1
}

