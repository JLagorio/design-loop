import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    root: { type: 'string' },
    task: { type: 'string' },
    note: { type: 'string' },
    metric: { type: 'string' },
    status: { type: 'string' }
  }
})

const action = positionals[0] || 'status'
if (!['init', 'ruling', 'complete', 'blocked', 'experiment', 'status'].includes(action)) {
  throw new Error('Usage: dl-workspace.mjs <init|ruling|complete|blocked|experiment|status> --root DIR --task SLUG [--note TEXT]')
}
const slug = String(values.task || '').trim()
if (!/^[a-z][a-z0-9-]{0,63}$/.test(slug)) {
  throw new Error('Provide a valid lowercase hyphenated --task SLUG')
}

const resolvedRoot = resolve(values.root || process.cwd())
if (!lstatSync(resolvedRoot).isDirectory()) throw new Error('Expected a directory --root')
const root = realpathSync(resolvedRoot)

const dlDir = join(root, '.design-loop')
const workspacesDir = join(dlDir, 'workspaces')
const taskDir = join(workspacesDir, slug)
for (const dir of [dlDir, workspacesDir, taskDir]) {
  const info = lstatSync(dir, { throwIfNoEntry: false })
  if (!info) mkdirSync(dir, { mode: 0o700 })
  else if (!info.isDirectory() || lstatSync(dir).isSymbolicLink()) {
    throw new Error(`Unsafe non-directory or symlink path at ${dir}`)
  }
}

const progressPath = join(taskDir, 'progress.md')
const tsvPath = join(taskDir, 'results.tsv')
const stamp = new Date().toISOString()

if (action === 'init') {
  if (!existsSync(progressPath)) {
    writeFileSync(
      progressPath,
      `# DL Workspace Ledger — task: ${slug}\nStarted: ${stamp}\n${values.note ? `Context: ${values.note}\n` : ''}\n## Timeline\n`,
      { mode: 0o600 }
    )
  }
  if (!existsSync(tsvPath)) {
    writeFileSync(tsvPath, 'timestamp\tmetric\tstatus\tdescription\n', { mode: 0o600 })
  }
} else if (action === 'ruling' || action === 'complete' || action === 'blocked') {
  if (!existsSync(progressPath)) {
    writeFileSync(progressPath, `# DL Workspace Ledger — task: ${slug}\nStarted: ${stamp}\n\n## Timeline\n`, { mode: 0o600 })
  }
  const tag = action === 'ruling' ? 'Ruling' : action === 'complete' ? 'Completed' : 'Blocked'
  appendFileSync(progressPath, `- [${stamp}] **${tag}**: ${String(values.note || '').trim() || '(no details)'}\n`)
} else if (action === 'experiment') {
  if (!existsSync(tsvPath)) writeFileSync(tsvPath, 'timestamp\tmetric\tstatus\tdescription\n', { mode: 0o600 })
  const clean = s => String(s || '').replace(/[\t\r\n]+/g, ' ').trim()
  appendFileSync(tsvPath, `${stamp}\t${clean(values.metric || '0')}\t${clean(values.status || 'keep')}\t${clean(values.note || '')}\n`)
}

const ledger = existsSync(progressPath) ? readFileSync(progressPath, 'utf8') : ''
const entries = ledger.split('\n').filter(l => l.startsWith('- ['))

console.log(JSON.stringify({
  ok: true,
  action,
  task: slug,
  workspace: `.design-loop/workspaces/${slug}`,
  progressPath: `.design-loop/workspaces/${slug}/progress.md`,
  entriesCount: entries.length,
  latestEntry: entries.at(-1) ?? null
}, null, 2))

