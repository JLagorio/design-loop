import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Records, parseDecisionMarkdown } from '../../skills/design-loop/scripts/records.mjs'
import { productRoot } from '../core/config.js'

export type DecisionSiteInput = { file: string; line: number }
export type GraduationKind = 'doc' | 'test' | 'story' | 'lint'
export type DecisionInput = {
  action?: 'record' | 'retire'
  id: string
  workflow?: string
  choice?: string
  why?: string
  actors?: string[]
  assumptions?: string[]
  applies_when?: string[]
  challenge_when?: string[]
  revisit_when?: string[]
  graduation?: GraduationKind
  graduated_to?: string
  supersedes?: string[]
  evidence?: DecisionSiteInput[]
  context?: string
  tradeoff?: string
  verify?: string
  reason?: string
}

const SLUG = /^[a-z][a-z0-9-]{0,63}$/
const GRADUATIONS = new Set<GraduationKind>(['doc', 'test', 'story', 'lint'])
const sha16 = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16)
const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && !/^(todo|tbd|unknown|placeholder)$/i.test(v.trim())
const stringList = (v: unknown): string[] => {
  if (v === undefined) return []
  if (!Array.isArray(v) || !v.every(nonEmpty)) throw Error('Expected an array of non-empty strings')
  return [...new Set(v.map(s => s.trim()))]
}
const yamlScalar = (value: string) => JSON.stringify(value)

function formatMarkdown(fields: {
  id: string
  status: 'active' | 'retired'
  workflow: string
  choice: string
  why: string
  actors: string[]
  assumptions: string[]
  applies_when: string[]
  challenge_when: string[]
  revisit_when: string[]
  graduation: GraduationKind
  graduated_to?: string
  supersedes: string[]
  evidence: string[]
  at: string
  context?: string
  tradeoff?: string
  verify?: string
  body?: string
}) {
  const lines = [
    '---',
    `id: ${fields.id}`,
    `status: ${fields.status}`,
    `workflow: ${yamlScalar(fields.workflow)}`,
    `choice: ${yamlScalar(fields.choice)}`,
    `why: ${yamlScalar(fields.why)}`,
  ]
  const pushList = (key: string, items: string[]) => {
    if (!items.length) {
      lines.push(`${key}: []`)
      return
    }
    lines.push(`${key}:`)
    for (const item of items) lines.push(`  - ${yamlScalar(item)}`)
  }
  pushList('actors', fields.actors)
  pushList('assumptions', fields.assumptions)
  pushList('applies_when', fields.applies_when)
  pushList('challenge_when', fields.challenge_when)
  pushList('revisit_when', fields.revisit_when)
  lines.push(`graduation: ${fields.graduation}`)
  if (fields.graduated_to) lines.push(`graduated_to: ${yamlScalar(fields.graduated_to)}`)
  pushList('supersedes', fields.supersedes)
  pushList('evidence', fields.evidence)
  lines.push(`at: ${yamlScalar(fields.at)}`, '---', '')
  if (fields.body?.trim()) {
    lines.push(fields.body.trim(), '')
  } else {
    lines.push(`# ${fields.workflow}: ${fields.choice}`, '')
    if (fields.context?.trim()) lines.push('## Context', '', fields.context.trim(), '')
    if (fields.tradeoff?.trim()) lines.push('## Trade-off', '', fields.tradeoff.trim(), '')
    if (fields.verify?.trim()) lines.push('## How to Verify', '', fields.verify.trim(), '')
  }
  return lines.join('\n')
}

function writeAtomic(root: string, relDir: string, fileName: string, content: string) {
  const baseDir = join(root, '.design-loop')
  for (const dir of [baseDir, join(root, relDir)]) {
    const info = lstatSync(dir, { throwIfNoEntry: false })
    if (!info) mkdirSync(dir, { mode: 0o700 })
    else if (!info.isDirectory()) throw Error('Expected unlinked .design-loop directories')
  }
  const target = join(root, relDir, fileName)
  const existing = lstatSync(target, { throwIfNoEntry: false })
  if (existing && (!existing.isFile() || existing.nlink !== 1)) {
    throw Error('Refusing to overwrite linked decision file')
  }
  const stage = mkdtempSync(join(root, relDir, '.stage-'))
  try {
    const tmp = join(stage, 'decision.md')
    writeFileSync(tmp, content, { flag: 'wx', mode: 0o600 })
    renameSync(tmp, target)
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}

function checkRelativePath(db: Records, path: string) {
  if (!nonEmpty(path) || /[\\:\x00-\x1f]/.test(path)) throw Error('Invalid project-relative path')
  const parts = path.split('/')
  if (parts.some(p => !p || p === '.' || p === '..' || p === '.git')) throw Error('Use a project-relative path')
  // Verify parent directory is inside root without links if it already exists on disk.
  if (db.has(path)) db.path(path)
  return path
}

export function listDecisions(root: string) {
  return new Records(productRoot(root)).listDecisions()
}

export function evaluateDecisions(
  root: string,
  options: { terms?: string[]; targetFile?: string; contextSignals?: string[] } = {}
) {
  return new Records(productRoot(root)).evaluateDecisions(options)
}

export function recordDecision(rootInput: string, raw: DecisionInput, write = false) {
  const root = productRoot(rootInput)
  const db = new Records(root)
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Expected a decision object')
  if (!nonEmpty(raw.id) || !SLUG.test(raw.id)) throw Error('Use a lowercase hyphenated decision ID')
  const id = raw.id
  const relPath = `.design-loop/decisions/${id}.md`

  if (raw.action === 'retire') {
    if (!db.has(relPath)) throw Error(`Unknown decision ${id}`)
    const existing = parseDecisionMarkdown(db.read(relPath).toString('utf8')) as Record<string, unknown>
    const reason = nonEmpty(raw.reason) ? raw.reason.trim() : 'Retired by owner'
    const updatedBody = [String(existing.body ?? '').trim(), `## Retired\n\n${reason}`].filter(Boolean).join('\n\n')
    const markdown = formatMarkdown({
      id,
      status: 'retired',
      workflow: String(existing.workflow ?? id),
      choice: String(existing.choice ?? ''),
      why: String(existing.why ?? ''),
      actors: Array.isArray(existing.actors) ? existing.actors.map(String) : [],
      assumptions: Array.isArray(existing.assumptions) ? existing.assumptions.map(String) : [],
      applies_when: Array.isArray(existing.applies_when) ? existing.applies_when.map(String) : [],
      challenge_when: Array.isArray(existing.challenge_when) ? existing.challenge_when.map(String) : [],
      revisit_when: Array.isArray(existing.revisit_when) ? existing.revisit_when.map(String) : [],
      graduation: GRADUATIONS.has(existing.graduation as GraduationKind) ? (existing.graduation as GraduationKind) : 'doc',
      graduated_to: nonEmpty(existing.graduated_to) ? String(existing.graduated_to) : undefined,
      supersedes: Array.isArray(existing.supersedes) ? existing.supersedes.map(String) : [],
      evidence: Array.isArray(existing.evidence) ? existing.evidence.map(String) : [],
      at: new Date().toISOString(),
      body: updatedBody
    })
    if (write) writeAtomic(root, '.design-loop/decisions', `${id}.md`, markdown)
    return { ok: true, action: 'retire', id, path: relPath, preview: !write, written: write, markdown }
  }

  if (!nonEmpty(raw.workflow) || !nonEmpty(raw.choice) || !nonEmpty(raw.why)) {
    throw Error('Supply workflow, choice and why for a rationale decision')
  }
  const applies_when = stringList(raw.applies_when)
  if (!applies_when.length) throw Error('Supply at least one applies_when trigger term')
  const actors = stringList(raw.actors)
  const assumptions = stringList(raw.assumptions)
  const challenge_when = stringList(raw.challenge_when)
  const revisit_when = stringList(raw.revisit_when)
  const supersedes = stringList(raw.supersedes)
  if (supersedes.some(old => !SLUG.test(old) || old === id)) throw Error('Invalid supersedes decision ID')
  const graduation: GraduationKind = raw.graduation ?? 'doc'
  if (!GRADUATIONS.has(graduation)) throw Error('Choose graduation of doc, test, story or lint')
  const graduated_to = raw.graduated_to !== undefined ? checkRelativePath(db, raw.graduated_to) : undefined

  const evidenceRefs: string[] = []
  for (const site of raw.evidence ?? []) {
    if (!site || !nonEmpty(site.file) || !Number.isSafeInteger(site.line) || site.line < 1) {
      throw Error('Cite project-relative file and 1-based line in evidence')
    }
    if (site.file.startsWith('.design-loop/')) throw Error('Cite product files outside .design-loop/')
    const lines = db.read(site.file).toString('utf8').split(/\r?\n/)
    const lineText = lines[site.line - 1]?.trim()
    if (!lineText) throw Error(`Cite a nonblank line in ${site.file}`)
    evidenceRefs.push(`${site.file}:${site.line}#${sha16(lineText)}`)
  }

  const markdown = formatMarkdown({
    id,
    status: 'active',
    workflow: raw.workflow.trim(),
    choice: raw.choice.trim(),
    why: raw.why.trim(),
    actors,
    assumptions,
    applies_when,
    challenge_when,
    revisit_when,
    graduation,
    graduated_to,
    supersedes,
    evidence: evidenceRefs,
    at: new Date().toISOString(),
    context: raw.context,
    tradeoff: raw.tradeoff,
    verify: raw.verify
  })

  const retired: string[] = []
  if (write) {
    writeAtomic(root, '.design-loop/decisions', `${id}.md`, markdown)
    for (const oldId of supersedes) {
      const oldRel = `.design-loop/decisions/${oldId}.md`
      if (db.has(oldRel)) {
        recordDecision(root, { action: 'retire', id: oldId, reason: `Superseded by ${id}` }, true)
        retired.push(oldId)
      }
    }
  }
  return {
    ok: true,
    action: 'record',
    id,
    path: relPath,
    preview: !write,
    written: write,
    retired,
    evidence: evidenceRefs,
    markdown
  }
}

export function decisionsCommand(
  rootInput: string,
  options: { input?: string; write?: boolean; query?: string; target?: string; context?: string } = {}
) {
  const root = productRoot(rootInput)
  const db = new Records(root)
  if (options.input) {
    const raw = db.json(options.input) as DecisionInput
    return recordDecision(root, raw, !!options.write)
  }
  const terms = options.query ? options.query.split(',').map(s => s.trim()).filter(Boolean) : []
  const contextSignals = options.context ? options.context.split(',').map(s => s.trim()).filter(Boolean) : []
  if (terms.length || options.target || contextSignals.length) {
    const evaluated = db.evaluateDecisions({ terms, targetFile: options.target, contextSignals })
    return {
      ok: true,
      mode: 'evaluate',
      query: { terms, target: options.target ?? null, context: contextSignals },
      counts: {
        total: evaluated.length,
        reuse: evaluated.filter((d: { stance: string }) => d.stance === 'reuse').length,
        challenge: evaluated.filter((d: { stance: string }) => d.stance === 'challenge').length,
        revisit: evaluated.filter((d: { stance: string }) => d.stance === 'revisit').length
      },
      decisions: evaluated
    }
  }
  const listed = db.listDecisions()
  return {
    ok: true,
    mode: 'list',
    counts: {
      active: listed.active.length,
      stale: listed.stale.length,
      retired: listed.retired.length
    },
    ...listed
  }
}

