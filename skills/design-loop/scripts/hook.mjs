import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { engineJson, enginePath } from './engine-json.mjs'
import { Records } from './records.mjs'

const here = dirname(fileURLToPath(import.meta.url))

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

// The two checks run together, so an edit waits for the slower one only.
const DEFAULT_TIMEOUT = 15000
// The engine declines tests, stories and excluded files. Nothing went wrong.
const NOT_APPLICABLE = /^Choose (?:an indexed production source|a production file)/

function hookTimeout() {
  const ms = Number(process.env.DESIGN_LOOP_HOOK_TIMEOUT_MS)
  return Number.isSafeInteger(ms) && ms > 0 ? ms : DEFAULT_TIMEOUT
}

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

const NO_INPUT = { path: '', event: '' }

function readStdinInput() {
  if (process.stdin.isTTY) return NO_INPUT
  try {
    const raw = readFileSync(0, 'utf8').trim()
    if (!raw) return NO_INPUT
    const parsed = JSON.parse(raw)
    return {
      path:
        parsed?.tool_input?.file_path ||
        parsed?.tool_input?.path ||
        parsed?.file_path ||
        parsed?.path ||
        '',
      event: parsed?.hook_event_name || ''
    }
  } catch {
    return NO_INPUT
  }
}

// Claude Code drops plain stdout from PostToolUse hooks. Only additionalContext
// reaches the agent. Other hosts and direct runs keep plain text.
function report(text, event) {
  console.log(
    event === 'PostToolUse'
      ? JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: text } })
      : text
  )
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

async function runPostEdit(root, rawFile) {
  const input = rawFile ? { path: rawFile, event: '' } : readStdinInput()
  const rel = resolveTargetRelative(root, input.path)
  if (!rel || !existsSync(enginePath)) return

  const timeout = hookTimeout()
  const [peers, design] = await Promise.all([
    engineJson(['peers', '--target', rel, '--root', root], { timeout }),
    engineJson(['design', '--root', root], { timeout })
  ])

  const warnings = []
  for (const f of peers.value?.findings || []) {
    warnings.push({
      rank: PRIORITY_RULES.get(f.rule) ?? 20,
      text: `[design-loop] ${f.rule} in ${rel}: ${f.observation}`
    })
  }
  for (const f of design.value?.findings || []) {
    if (f.file !== rel) continue
    if (!PRIORITY_RULES.has(f.rule) && warnings.length >= 2) continue
    warnings.push({
      rank: PRIORITY_RULES.get(f.rule) ?? 30,
      text: `[design-loop] ${f.rule} at ${rel}:${f.line}: ${f.message}`
    })
  }

  // Silence means both checks ran and found nothing. Say so when one did not.
  const lines = []
  const unfinished = []
  if (peers.error && !NOT_APPLICABLE.test(peers.error)) unfinished.push(`peer check ${peers.error}`)
  if (design.error) unfinished.push(`design check ${design.error}`)
  if (unfinished.length) {
    lines.push(
      `[design-loop] ${rel} was not fully checked (${unfinished.join('; ')}). This is not a clean result. ` +
      `Before calling the UI done, run: node ${JSON.stringify(join(here, '../../dl-craft/scripts/craft-audit.mjs'))} --root ${JSON.stringify(root)} --target ${JSON.stringify(rel)}`
    )
  }

  warnings.sort((a, b) => a.rank - b.rank)
  const seen = new Set()
  const top = []
  for (const w of warnings) {
    if (seen.has(w.text)) continue
    seen.add(w.text)
    top.push(w.text)
    if (top.length >= 3) break
  }
  lines.push(...top)
  if (lines.length) report(lines.join('\n'), input.event)
}

const { cmd, root: rawRoot, file } = parseFlags(process.argv.slice(2))
const root = canonicalRoot(rawRoot)
if (root) {
  if (cmd === 'session-start') runSessionStart(root)
  else if (cmd === 'post-edit') await runPostEdit(root, file)
}
process.exit(0)

