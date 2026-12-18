import { spawnSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Records } from './records.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const enginePath = join(here, 'engine.mjs')

const UI_EXT = /\.(?:[jt]sx?|css)$/i
const NON_PROD = /(?:^|\/)(?:\.design-loop|node_modules|dist|build|coverage|__tests__|__mocks__|__fixtures__|tests?|specs?|e2e|cypress|stories|demos?)\/|\.(?:test|spec|e2e|cy|stories|story|demo)\./i
const PRIORITY_RULES = new Map([
  ['filter-reset-on-close', 1],
  ['teammate-picker-drift', 2],
  ['work-shape-matrix', 3],
  ['shared-control-bypass', 4],
  ['design.focus', 5],
  ['design.clickable', 6]
])

function canonicalRoot(input) {
  const resolved = resolve(input || process.cwd())
  try {
    const st = lstatSync(resolved)
    if (!st.isDirectory() || st.isSymbolicLink()) return null
    return realpathSync(resolved)
  } catch {
    return null
  }
}

function parseFlags(argv) {
  const [cmd = 'session-start', ...rest] = argv
  let root
  let file
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--root' && rest[i + 1]) { root = rest[++i]; continue }
    if (rest[i] === '--file' && rest[i + 1]) { file = rest[++i]; continue }
  }
  return { cmd, root, file }
}

function readStdinPath() {
  if (process.stdin.isTTY) return ''
  try {
    const raw = readFileSync(0, 'utf8').trim()
    if (!raw) return ''
    const parsed = JSON.parse(raw)
    return (
      parsed?.tool_input?.file_path ||
      parsed?.tool_input?.path ||
      parsed?.file_path ||
      parsed?.path ||
      ''
    )
  } catch {
    return ''
  }
}

function runSessionStart(root) {
  const storeDir = join(root, '.design-loop')
  if (!existsSync(storeDir)) return
  try {
    if (lstatSync(storeDir).isSymbolicLink()) return
  } catch {
    return
  }
  try {
    const db = new Records(root)
    const { active = [], stale = [] } = db.listDecisions()
    const status = db.status()
    const openDispatch = Array.isArray(status.dispatch) ? status.dispatch : []
    if (!active.length && !stale.length && !openDispatch.length) return

    const lines = ['Design Loop continuity brief:']
    for (const d of stale.slice(0, 3)) {
      lines.push(`- REVISIT ${d.id}: cited source lines changed (${d.revisit_when || d.choice || 'verify assumptions'})`)
    }
    for (const d of active.slice(0, 4)) {
      const challenge = d.challenge_when ? ` [challenge when: ${d.challenge_when}]` : ''
      lines.push(`- ${d.id}: ${d.choice} — ${d.why}${challenge}`)
    }
    if (openDispatch.length) {
      lines.push(`- Open review tasks: ${openDispatch.slice(0, 3).map(t => `${t.id} (${t.state})`).join(', ')}`)
    }
    const text = lines.join('\n')
    const words = text.split(/\s+/).filter(Boolean)
    console.log(words.length > 240 ? words.slice(0, 240).join(' ') + '…' : text)
  } catch {
    // Hooks always exit 0 on malformed/partial folders rather than blocking the agent.
  }
}

function resolveTargetRelative(root, rawFile) {
  if (!rawFile || typeof rawFile !== 'string') return ''
  let normalizedInput = rawFile
  if (isAbsolute(rawFile) && existsSync(rawFile)) {
    try {
      if (lstatSync(rawFile).isSymbolicLink()) return ''
      normalizedInput = join(realpathSync(dirname(rawFile)), basename(rawFile))
    } catch {
      return ''
    }
  }
  const candidate = isAbsolute(normalizedInput) ? relative(root, normalizedInput) : normalizedInput
  const rel = candidate.replaceAll('\\', '/').replace(/^\.\//, '')
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return ''
  if (!UI_EXT.test(rel) || NON_PROD.test(rel)) return ''
  const abs = join(root, rel)
  try {
    if (!existsSync(abs) || lstatSync(abs).isSymbolicLink()) return ''
  } catch {
    return ''
  }
  return rel
}

function runPostEdit(root, rawFile) {
  const inputPath = rawFile || readStdinPath()
  const rel = resolveTargetRelative(root, inputPath)
  if (!rel || !existsSync(enginePath)) return

  const warnings = []
  const peerRun = spawnSync(
    process.execPath,
    [enginePath, 'peers', '--target', rel, '--root', root, '--json'],
    { encoding: 'utf8', timeout: 8000 }
  )
  if (peerRun.status === 0 && peerRun.stdout) {
    try {
      const parsed = JSON.parse(peerRun.stdout)
      for (const f of parsed.findings || []) {
        warnings.push({
          rank: PRIORITY_RULES.get(f.rule) ?? 20,
          text: `[design-loop] ${f.rule} in ${rel}: ${f.observation}`
        })
      }
    } catch {
      // Ignore parse failures cleanly
    }
  }

  const designRun = spawnSync(
    process.execPath,
    [enginePath, 'design', '--root', root, '--json'],
    { encoding: 'utf8', timeout: 8000 }
  )
  if (designRun.status === 0 && designRun.stdout) {
    try {
      const parsed = JSON.parse(designRun.stdout)
      for (const f of parsed.findings || []) {
        if (f.file !== rel) continue
        if (!PRIORITY_RULES.has(f.rule) && warnings.length >= 2) continue
        warnings.push({
          rank: PRIORITY_RULES.get(f.rule) ?? 30,
          text: `[design-loop] ${f.rule} at ${rel}:${f.line}: ${f.message}`
        })
      }
    } catch {
      // Ignore parse failures cleanly
    }
  }

  if (!warnings.length) return
  warnings.sort((a, b) => a.rank - b.rank)
  const seen = new Set()
  const top = []
  for (const w of warnings) {
    if (seen.has(w.text)) continue
    seen.add(w.text)
    top.push(w.text)
    if (top.length >= 3) break
  }
  console.log(top.join('\n'))
}

const { cmd, root: rawRoot, file } = parseFlags(process.argv.slice(2))
const root = canonicalRoot(rawRoot)
if (root) {
  if (cmd === 'session-start') runSessionStart(root)
  else if (cmd === 'post-edit') runPostEdit(root, file)
}
process.exit(0)

