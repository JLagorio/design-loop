// Read-only evidence and recall helper. The host writes ordinary project files.
// This checks local consistency, not the identity or honesty of participants.
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const base = '.design-loop'
const actions = { options: 'choose', design: 'approve', lesson: 'adopt', transfer: 'share' }
const kinds = new Set([...Object.keys(actions), 'init', 'audit', 'fix', 'prototype', 'build', 'storybook', 'verify', 'refresh'])
const needs = { prototype: 'options', design: 'prototype', build: 'design' }
const safeSignals = new Set([
  'concurrent', 'collaborator', 'collaborative', 'multi-user', 'shared-queue', 'websocket', 'broadcast',
  'polling', 'subscribe', 'subscription', 'lock', 'conflict', 'optimistic', 'auto-complete', 'reassign',
  'permission', 'role', 'team', 'assignee', 'filter', 'panel', 'modal', 'drawer', 'draft', 'undo', 'retry',
  'queue', 'review', 'triage', 'interruption'
])
const fail = message => { throw new Error(message) }
const expect = (test, message) => { if (!test) fail(message) }
const filled = s => typeof s === 'string' && !!s.trim() && !/^(todo|tbd|unknown|placeholder)$/i.test(s.trim())
const clean = s => s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')
const tokensOf = s => clean(String(s ?? '')).split(/[^a-z0-9-]+/).filter(t => t.length >= 2)
function stemToken(t) {
  return t.replace(/(?:ingly|edly|ment|tion|ions|ings|ing|ers|ies|ly|ed|es|s)$/, '')
}
function tokensMatch(a, b) {
  if (a === b) return true
  if (a.length >= 5 && b.length >= 5) {
    const sa = stemToken(a), sb = stemToken(b)
    if (sa.length >= 4 && sa === sb) return true
    if (a.startsWith(b) || b.startsWith(a)) return true
  }
  return false
}
const slug = s => {
  expect(typeof s === 'string' && /^[a-z][a-z0-9-]{0,79}$/.test(s), 'Invalid record ID')
  return s
}
const array = a => Array.isArray(a) && a.length > 0
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const date = s => filled(s) && /^\d{4}-\d\d-\d\dT/.test(s) && Number.isFinite(Date.parse(s))
const fields = (o, list) => {
  for (const k of list) expect(filled(o?.[k]), 'Missing ' + k)
}
const validIdList = a => Array.isArray(a) && a.every(slug) && new Set(a).size === a.length

function unquoteYaml(raw) {
  const s = raw.trim()
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    if (s.startsWith('"')) {
      try { return JSON.parse(s) } catch { return s.slice(1, -1) }
    }
    return s.slice(1, -1).replaceAll("''", "'")
  }
  return s
}

export function parseDecisionMarkdown(rawText) {
  const normalized = String(rawText ?? '').replace(/\r\n/g, '\n')
  if (!normalized.startsWith('---\n')) throw Error('Expected YAML frontmatter in decision markdown')
  const close = normalized.indexOf('\n---\n', 4)
  const end = close >= 0 ? close : normalized.endsWith('\n---') ? normalized.length - 4 : -1
  if (end < 0) throw Error('Unterminated YAML frontmatter in decision markdown')
  const front = normalized.slice(4, end)
  const body = (close >= 0 ? normalized.slice(close + 5) : '').trim()
  const data = {}
  let currentKey = null
  for (const line of front.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    const item = /^\s+-\s+(.*)$/.exec(line)
    if (item && currentKey) {
      if (!Array.isArray(data[currentKey])) data[currentKey] = []
      data[currentKey].push(unquoteYaml(item[1]))
      continue
    }
    const kv = /^([a-zA-Z_][a-zA-Z0-9_-]*):\s*(.*)$/.exec(line)
    if (!kv) continue
    currentKey = kv[1]
    const rest = kv[2].trim()
    if (!rest) {
      data[currentKey] = []
    } else if (rest.startsWith('[') && rest.endsWith(']')) {
      const inner = rest.slice(1, -1).trim()
      data[currentKey] = inner ? inner.split(',').map(unquoteYaml).filter(Boolean) : []
    } else {
      data[currentKey] = unquoteYaml(rest)
    }
  }
  return { ...data, body }
}

function parseEvidenceRef(ref) {
  const match = /^(.*):(\d+)(?:#([a-f0-9]{16}))?$/i.exec(String(ref ?? '').trim())
  if (!match) return null
  return { file: match[1], line: Number(match[2]), hash: match[3]?.toLowerCase() }
}

export class Records {
  constructor(root) {
    this.root = realpathSync(root)
    expect(lstatSync(this.root).isDirectory(), 'Choose a project directory')
  }

  path(relative) {
    expect(filled(relative) && !/[\\:\x00-\x1f]/.test(relative), 'Invalid relative path')
    let p = this.root
    for (const part of relative.split('/')) {
      expect(part && !['.', '..', '.git'].includes(part), 'Use a project-relative file')
      expect(!/^(?:\.env(?:\..*)?|\.npmrc|\.netrc|credentials(?:\..*)?|id_rsa|.*\.(?:key|p12|pem))$/i.test(part),
        'Remove private configuration from evidence')
      p = join(p, part)
      expect(!lstatSync(p).isSymbolicLink(), 'Symlink in evidence path')
    }
    return p
  }

  read(relative) {
    const p = this.path(relative)
    const meta = lstatSync(p)
    expect(meta.nlink === 1, 'Use single-link files as evidence')
    expect(meta.isFile() && meta.size > 0 && meta.size <= 64 * 1024 * 1024, 'Expected nonempty evidence up to 64 MiB')
    return readFileSync(p)
  }

  json(relative) {
    const raw = this.read(relative)
    let value
    try { value = JSON.parse(raw.toString('utf8')) } catch { fail('Malformed JSON record') }
    expect(value && typeof value === 'object' && !Array.isArray(value), 'Expected a JSON record')
    return value
  }

  has(relative) {
    try { this.path(relative); return true }
    catch (error) {
      if (error.code === 'ENOENT') return false
      throw error
    }
  }

  ids(dir) {
    try {
      return readdirSync(this.path(base + '/' + dir)).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort()
    } catch (error) {
      if (error.code === 'ENOENT') return []
      throw error
    }
  }

  snapshot(files) {
    expect(array(files) && files.length === new Set(files).size && files.every(filled), 'Supply unique files')
    const paths = [...files].sort()
    return { files: paths, digest: hash(JSON.stringify(paths.map(file => [file, hash(this.read(file))]))) }
  }

  match(snapshot, label) {
    expect(snapshot?.digest && this.snapshot(snapshot.files).digest === snapshot.digest, label + ' changed. Recheck the exact revision.')
  }

  // Each role can add regression cases. Original IDs and outcomes are immutable.
  verifyCases(prior, cases) {
    const implementations = prior.filter(d => ['build', 'storybook', 'fix'].includes(d.kind))
    expect(implementations.length, 'Verification requires the reviewed implementation')
    const expected = new Map()
    for (const item of cases) {
      expect(!expected.has(item.id) || expected.get(item.id) === item.expected, 'Conflicting case expectations')
      expected.set(item.id, item.expected)
    }
    for (const review of implementations) {
      for (const check of review.checks) {
        expect(expected.get(check.case) === check.expected,
          'Repeat the original case and expected outcome from ' + review.id + ' for ' + check.case)
      }
    }
  }

  response(packet, earliest = -Infinity) {
    const { resultPath, role, reviewer } = packet
    const { id, revision, subjectDigest, method, at, checks, evidence, verdict, ...result } = this.json(resultPath)
    expect(id === packet.id && revision === packet.revision && result.role === role &&
      result.reviewer === reviewer, 'Stale result or unexpected reviewer')
    expect(subjectDigest === packet.subject.digest, 'Recheck the exact working files')
    expect(filled(method) && filled(at) && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(at) &&
      Date.parse(at) >= earliest, 'Missing method, invalid UTC timestamp or newer prerequisite')
    expect(Array.isArray(evidence?.files) && evidence.files.length && evidence.files.every(path =>
      filled(path) && path.startsWith(packet.evidenceDir + '/')),
      'Use independent evidence in the assigned directory')
    this.match(evidence, 'Reviewer evidence')
    expect(Array.isArray(checks) && checks.length === packet.cases.length, 'Missing or additional cases')
    const observations = packet.cases.map(c => {
      const check = checks.find(entry => entry?.case === c.id)
      expect(filled(check?.observed) && evidence.files.includes(check.evidence) &&
        ['pass', 'fail', 'blocked'].includes(check.result), 'Missing observation, evidence or result for ' + c.id)
      return { case: c.id, role, reviewer, expected: c.expected, observed: check.observed, evidence: check.evidence, result: check.result }
    })
    const states = observations.map(c => c.result)
    const actual = states.includes('blocked') ? 'blocked' : states.includes('fail') ? 'fail' : 'pass'
    expect(verdict === actual, 'Missing or inconsistent reviewer verdict')
    return { reviewer, role, resultPath, method, at, checks: observations, evidence, verdict }
  }

  // A decision is valid only if its own review and every prerequisite still pass.
  review(id, chain = []) {
    slug(id)
    expect(!chain.includes(id) && chain.length < 20, 'Review dependency cycle or excessive depth')
    const r = this.json(base + '/reviews/' + id + '.json')
    expect(!this.has(base + '/dispatch/' + id + '/failure.json'), 'Review already has a recorded failure')
    fields(r, ['kind', 'author', 'reviewer', 'method', 'verdict'])
    expect(r.id === id && kinds.has(r.kind) && date(r.at), 'Invalid review identity, kind or time')
    slug(r.task)
    expect(clean(r.author) !== clean(r.reviewer), 'An author cannot verify their own work')
    expect(r.verdict === 'pass', 'Review is pending, failed or blocked')
    this.match(r.subject, 'Reviewed material')
    this.match(r.evidence, 'Reviewer evidence')
    expect(!r.evidence.files.some(p => r.subject.files.includes(p)), 'Use independent evidence')
    expect(r.subject.files.some(file => !/^\.design-loop\/(?:reviews|decisions)\//.test(file)),
      'Bind the work itself, in addition to prior records')
    expect(array(r.checks), 'Missing checks')
    for (const c of r.checks) {
      fields(c, ['case', 'expected', 'observed', 'evidence'])
      expect(c.result === 'pass' && r.evidence.files.includes(c.evidence), 'Unverified check or unbound evidence')
    }
    const manifestPath = base + '/dispatch/' + id + '/manifest.json'
    const manifest = this.has(manifestPath) ? this.json(manifestPath) : undefined
    if (manifest?.task !== undefined) {
      expect(manifest.id === id && manifest.task === r.task && manifest.kind === r.kind &&
        array(manifest.roles) && array(r.reviewers) && manifest.roles.length === r.reviewers.length &&
        manifest.roles.every(role => r.reviewers.some(x => x.role === role && x.resultPath)),
        'Receipt disagrees with dispatch manifest')
    }
    if (r.reviewers !== undefined) {
      expect(array(r.reviewers) && r.reviewers.map(x => x.reviewer).join(', ') === r.reviewer, 'Invalid review roster')
      const people = new Set([clean(r.author)]), roles = new Set()
      let total = 0
      for (const x of r.reviewers) {
        fields(x, ['role', 'reviewer'])
        expect(!people.has(clean(x.reviewer)) && !roles.has(x.role), 'Each role needs a distinct reviewer')
        people.add(clean(x.reviewer))
        roles.add(x.role)
        if (x.resultPath === undefined && !r.reviewers.some(p => p.resultPath !== undefined)) continue
        expect(x.resultPath === base + '/dispatch/' + id + '/' + slug(x.role) + '/result.json' &&
          r.evidence.files.includes(x.resultPath), 'Missing reviewer result')
        const result = this.json(x.resultPath)
        const checks = r.checks.filter(c => c.reviewer === x.reviewer && c.role === x.role)
        expect(result.id === id && result.role === x.role && result.reviewer === x.reviewer &&
          result.verdict === 'pass' && array(result.checks) && checks.length === result.checks.length &&
          result.checks.every(k => checks.some(c => c.case === k.case && c.observed === k.observed &&
            c.result === k.result && c.evidence === k.evidence)), 'Reviewer results disagree with the receipt')
        // v0.4 binds packets to receipts so changing the original expectation is detectable.
        const packetPath = base + '/dispatch/' + id + '/' + x.role + '/packet.json'
        if (manifest?.task !== undefined) {
          expect(r.evidence.files.includes(packetPath) && manifest.revision === result.revision,
            'Missing packet or changed dispatch revision')
        }
        if (r.evidence.files.includes(packetPath)) {
          const packet = this.json(packetPath)
          expect(packet.id === id && packet.kind === r.kind && packet.task === r.task && packet.role === x.role &&
            packet.reviewer === x.reviewer && packet.revision === result.revision &&
            packet.cases.length === checks.length && packet.cases.every(item =>
              checks.some(c => c.case === item.id && c.expected === item.expected)), 'Changed packet cases or assignment')
        }
        total += checks.length
      }
      if (total) expect(total === r.checks.length, 'Unassigned checks in receipt')
    }
    const deps = r.dependsOn ?? []
    expect(validIdList(deps), 'Invalid review references')
    const prior = deps.map(dep => {
      const ref = this.gate(dep, [...chain, id])
      expect(Date.parse(r.at) >= Date.parse(ref.at), 'Recheck a newer dependency')
      const parents = [base + '/reviews/' + dep + '.json']
      if (actions[ref.kind]) {
        const path = base + '/decisions/' + dep + '.json'
        expect(Date.parse(r.at) >= Date.parse(this.json(path).at), 'Owner decision postdates dependent review')
        parents.push(path)
      }
      expect(parents.every(f => r.subject.files.includes(f)), 'Bind prerequisite review and decision to subject')
      return ref
    })
    const scoped = prior.filter(d => d.task === r.task)
    if (needs[r.kind]) expect(scoped.some(d => d.kind === needs[r.kind]), 'Missing ' + needs[r.kind] + ' review for task')
    if (r.kind === 'verify') {
      const checkScope = checks => this.verifyCases(scoped, checks.map(c => ({ id: c.case, expected: c.expected })))
      checkScope(r.checks)
      for (const x of r.reviewers ?? []) {
        if (x.resultPath) checkScope(r.checks.filter(c => c.reviewer === x.reviewer && c.role === x.role))
      }
    }
    if (r.kind === 'lesson') expect(prior.some(d => ['verify', 'audit', 'init', 'refresh', 'prototype'].includes(d.kind)),
      'A lesson needs an independently checked source')
    if (r.kind === 'lesson') {
      const { provenance } = this.lessonFields(r)
      if (provenance !== undefined) {
        expect(provenance && r.subject.files.includes(provenance.input) &&
          this.snapshot([provenance.input]).digest === provenance.digest, 'Bind the unchanged learning batch')
        expect(array(provenance.reviews) && validIdList(provenance.reviews) &&
          provenance.reviews.includes(provenance.trial) && provenance.reviews.every(dep => deps.includes(dep)),
          'Require all learning source reviews and the trial')
        expect(array(provenance.caseIds) && provenance.caseIds.every(key => r.checks.some(c => c.case === key)),
          'Repeat each trial case in the lesson review')
        expect(this.snapshot(provenance.reviews.map(dep => base + '/reviews/' + dep + '.json')).digest ===
          provenance.reviewDigest, 'Source reviews changed. Re-evaluate the lesson.')
        this.verifyExperiment(provenance, r.subject, r.reviewers?.map(x => x.reviewer) ?? [r.reviewer], prior)
      }
    }
    return r
  }

  // Check at dispatch and again at recall, including manually supplied receipts.
  verifyExperiment(provenance, subject, reviewers, prior) {
    const batch = this.json(provenance.input)
    if (batch.version !== 2 && !provenance.experiment) return
    const trial = batch.trials?.find(t => t.review === provenance.trial)
    const source = prior.find(r => r.id === provenance.trial)
    const study = provenance.experiment
    expect(batch.version === 2 && trial && source && study?.measurement === 'paired-events' &&
      study.metric === trial.metric && array(trial.cases) && array(study.artifacts),
      'Bind the measured experiment to its trial')
    const artifacts = [trial.control, trial.variant, ...trial.cases.map(c => c.fixture)]
    expect(artifacts.length === study.artifacts.length && artifacts.every(file =>
      study.artifacts.includes(file) && subject.files.includes(file) && source.subject.files.includes(file)) &&
      trial.cases.every(c => provenance.caseIds.includes(c.id) &&
        source.checks.some(check => check.case === c.id && check.evidence === c.evidence)),
      'Include both versions and all measured fixtures and checks')
    const participants = new Set(prior.flatMap(r =>
      [r.author, ...(r.reviewers?.map(x => x.reviewer) ?? [r.reviewer])]).map(clean))
    expect(reviewers.every(person => !participants.has(clean(person))),
      'Use a fresh lesson reviewer independent of the sources and trial')
  }

  gate(id, chain = []) {
    const r = this.review(id, chain)
    if (!actions[r.kind]) return r
    const d = this.json(base + '/decisions/' + id + '.json')
    fields(d, ['by', 'reason'])
    expect(d.id === id && d.action === actions[r.kind] && d.subject === r.subject.digest && d.review === hash(this.read(base + '/reviews/' + id + '.json')) &&
      date(d.at) && Date.parse(d.at) >= Date.parse(r.at), 'Missing or outdated owner decision')
    if (d.action === 'choose') expect(['A', 'B', 'C', 'D'].includes(d.option), 'Choice requires A–D')
    if (r.kind === 'lesson') {
      const retired = new Set(this.ids('retired'))
      expect(!retired.has(id), 'Lesson is retired')
      const lesson = this.lessonFields(r)
      if (lesson.provenance?.experiment?.measurement === 'paired-events') {
        const people = [r.author, ...(r.reviewers?.map(x => x.reviewer) ?? [r.reviewer])]
        expect(people.every(person => clean(person) !== clean(d.by)), 'Use an independent owner for adoption')
      }
      for (const old of lesson.supersedes ?? [])
        expect(retired.has(old), 'Archive the superseded lesson first')
    }
    return r
  }

  lessonFields(r) {
    const id = r.id
    const path = base + '/knowledge/' + slug(id) + '.json'
    const entry = this.json(path)
    expect(r.kind === 'lesson' && r.subject.files.includes(path), 'Lesson is not bound to this review')
    fields(entry, ['trigger', 'scope', 'exception', 'test', 'revisit'])
    expect(entry.id === id && array(entry.steps) && entry.steps.every(filled) &&
      array(entry.tags) && entry.tags.every(filled), 'Invalid lesson')
    expect(validIdList(entry.supersedes ?? []) && !(entry.supersedes ?? []).includes(id), 'Invalid supersession')
    return entry
  }

  conflicts(a, b) {
    return a.id !== b.id && clean(a.scope) === clean(b.scope) &&
      (clean(a.trigger) === clean(b.trigger) ||
        (filled(a.provenance?.topic) && filled(b.provenance?.topic) &&
          clean(a.provenance.topic) === clean(b.provenance.topic)))
  }

  decisionIds() {
    try {
      return readdirSync(this.path(base + '/decisions')).filter(f => f.endsWith('.md')).map(f => f.slice(0, -3)).sort()
    } catch (error) {
      if (error.code === 'ENOENT') return []
      throw error
    }
  }

  /** @param {Array<string | { file: string, line: number, hash?: string }>} [evidence] */
  checkDecisionEvidence(evidence = []) {
    const sites = []
    let fresh = true
    for (const entry of evidence) {
      const parsed = typeof entry === 'string' ? parseEvidenceRef(entry) : entry
      if (!parsed || !filled(parsed.file) || !Number.isSafeInteger(parsed.line) || parsed.line < 1) {
        fresh = false
        continue
      }
      let siteFresh = false
      try {
        const lines = this.read(parsed.file).toString('utf8').split(/\r?\n/)
        const text = lines[parsed.line - 1]?.trim()
        if (text) {
          siteFresh = parsed.hash ? hash(text).slice(0, 16) === parsed.hash : true
        }
      } catch {
        siteFresh = false
      }
      if (!siteFresh) fresh = false
      sites.push({ ...parsed, fresh: siteFresh })
    }
    return { fresh, sites }
  }

  listDecisions() {
    const raw = []
    const retiredIds = new Set()
    for (const id of this.decisionIds()) {
      try {
        slug(id)
        const doc = parseDecisionMarkdown(this.read(base + '/decisions/' + id + '.md').toString('utf8'))
        if (!filled(doc.choice) || !filled(doc.why)) continue
        const status = doc.status === 'retired' ? 'retired' : 'active'
        if (status === 'retired') retiredIds.add(id)
        for (const old of Array.isArray(doc.supersedes) ? doc.supersedes : []) retiredIds.add(String(old))
        const evidence = Array.isArray(doc.evidence) ? doc.evidence : []
        const { fresh, sites } = this.checkDecisionEvidence(evidence)
        raw.push({
          id: filled(doc.id) ? doc.id : id,
          status,
          workflow: filled(doc.workflow) ? doc.workflow : id,
          choice: doc.choice,
          why: doc.why,
          actors: Array.isArray(doc.actors) ? doc.actors : [],
          assumptions: Array.isArray(doc.assumptions) ? doc.assumptions : [],
          applies_when: Array.isArray(doc.applies_when) ? doc.applies_when : [],
          challenge_when: Array.isArray(doc.challenge_when) ? doc.challenge_when : [],
          revisit_when: Array.isArray(doc.revisit_when) ? doc.revisit_when : [],
          graduation: filled(doc.graduation) ? doc.graduation : 'doc',
          graduated_to: filled(doc.graduated_to) ? doc.graduated_to : undefined,
          supersedes: Array.isArray(doc.supersedes) ? doc.supersedes : [],
          evidence,
          sites,
          fresh,
          at: filled(doc.at) ? doc.at : undefined,
          body: doc.body || ''
        })
      } catch {
        // Skip malformed or symlinked markdown entries safely.
      }
    }
    const all = raw.map(d => ({ ...d, status: retiredIds.has(d.id) ? 'retired' : d.status }))
    const active = all.filter(d => d.status === 'active' && d.fresh)
    const stale = all.filter(d => d.status === 'active' && !d.fresh)
    const retired = all.filter(d => d.status === 'retired')
    return { active, stale, retired, all }
  }

  /** @param {{ terms?: string[], targetFile?: string, contextSignals?: string[] }} [options] */
  evaluateDecisions({ terms = [], targetFile = '', contextSignals = [] } = {}) {
    const { all } = this.listDecisions()
    const current = all.filter(d => d.status === 'active')
    if (!current.length) return []
    const signalTokens = new Set([
      ...terms.flatMap(tokensOf),
      ...contextSignals.flatMap(tokensOf),
      ...(targetFile ? tokensOf(targetFile) : [])
    ])
    const fileSignals = new Set()
    if (filled(targetFile)) {
      try {
        const text = this.read(targetFile).toString('utf8')
        for (const token of tokensOf(text)) {
          if (safeSignals.has(token)) fileSignals.add(token)
        }
      } catch {
        // Unreadable or non-existent target file is ignored safely.
      }
    }
    const allSignals = new Set([...signalTokens, ...fileSignals])
    const hasFilter = terms.length > 0 || filled(targetFile) || contextSignals.length > 0
    const results = []
    for (const d of current) {
      const scopeTokens = new Set([
        ...d.applies_when.flatMap(tokensOf),
        ...tokensOf(d.workflow),
        ...d.actors.flatMap(tokensOf),
        ...tokensOf(d.choice),
        ...tokensOf(d.why)
      ])
      const scopeList = [...scopeTokens]
      const topicList = [...new Set([...d.applies_when.flatMap(tokensOf), ...tokensOf(d.workflow)])]
      const signalList = [...allSignals]
      const matchedScope = signalList.filter(sig => scopeList.some(t => tokensMatch(sig, t)))
      const challengeSignals = signalList.filter(sig => !topicList.some(t => tokensMatch(sig, t)))
      const matchedChallenges = d.challenge_when.filter(cond => {
        const cTokens = tokensOf(cond).filter(t => !topicList.some(topic => tokensMatch(t, topic)))
        return cTokens.length > 0 && cTokens.some(t => challengeSignals.some(sig => tokensMatch(sig, t)))
      })
      const score = matchedScope.length + matchedChallenges.length
      if (hasFilter && score === 0) continue
      const stance = !d.fresh ? 'revisit' : matchedChallenges.length ? 'challenge' : 'reuse'
      const explanation = stance === 'revisit'
        ? `Evidence for "${d.choice}" changed or is missing. Revisit whether "${d.why}" still holds.`
        : stance === 'challenge'
          ? `Last time on ${d.workflow}, we chose "${d.choice}" because ${d.why}. New context (${matchedChallenges.join(', ')}) challenges an assumption—confirm whether to adapt before proceeding.`
          : `Reuse "${d.choice}" (${d.id}) because ${d.why}.`
      results.push({
        id: d.id,
        workflow: d.workflow,
        choice: d.choice,
        why: d.why,
        stance,
        fresh: d.fresh,
        score,
        matchedScope,
        matchedChallenges,
        assumptions: d.assumptions,
        revisit_when: d.revisit_when,
        graduation: d.graduation,
        graduated_to: d.graduated_to,
        sites: d.sites,
        explanation
      })
    }
    const order = { challenge: 0, revisit: 1, reuse: 2 }
    results.sort((a, b) => b.score - a.score || order[a.stance] - order[b.stance] || a.id.localeCompare(b.id))
    return results
  }

  recall(words = []) {
    const usable = [], excluded = []
    for (const id of this.ids('knowledge')) {
      try {
        usable.push(this.lessonFields(this.gate(id)))
      } catch (error) {
        excluded.push({ id, reason: error.code === 'ENOENT' ? 'Missing review, decision or file' : error.message })
      }
    }
    const matches = []
    for (const entry of usable) {
      if (usable.some(other => this.conflicts(entry, other))) {
        excluded.push({ id: entry.id, reason: 'Conflicting active lessons. Reconcile before reuse.' })
        continue
      }
      const terms = [entry.scope, entry.trigger, ...entry.tags].join(' ').toLowerCase()
      const score = words.filter(w => terms.includes(clean(w))).length
      if (!words.length || score) {
        const { id, scope, trigger, steps, exception, test, revisit, tags } = entry
        matches.push({ score, id, scope, trigger, steps, exception, test, revisit, tags })
      }
    }
    matches.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    const decisions = this.evaluateDecisions({ terms: words })
    return { matches: matches.slice(0, 5), decisions: decisions.slice(0, 10), excluded, more: Math.max(0, matches.length - 5) }
  }

  // A damaged historical manifest can strand an otherwise unrelated task.
  // Infer only exclusion, never a passing result or permission to reset retries.
  // Keep these folders visible to unscoped status for repair.
  unrelatedDispatch(id, scope) {
    try {
      const prefix = base + '/dispatch/' + slug(id) + '/'
      const entries = readdirSync(this.path(prefix.slice(0, -1)), { withFileTypes: true })
      let found = false, identity
      for (const entry of entries) {
        if (entry.isSymbolicLink()) return false
        if (!entry.isDirectory()) {
          if (!['manifest.json', 'failure.json'].includes(entry.name)) continue
          let meta
          try { meta = this.json(prefix + entry.name) }
          catch {
            if (entry.name === 'manifest.json') continue
            return false
          }
          if (meta.id !== id || (meta.task && meta.task === scope.task && meta.kind === scope.kind)) return false
          if (meta.task) {
            const next = [slug(meta.task), meta.kind, meta.revision].join('/')
            if (identity && identity !== next) return false
            identity = next
          }
          continue
        }
        const role = slug(entry.name)
        const path = prefix + role + '/'
        const packet = this.json(path + 'packet.json')
        if (packet.id !== id || packet.role !== role || packet.resultPath !== path + 'result.json' ||
          packet.evidenceDir !== path + 'evidence' || !filled(packet.revision) || !kinds.has(packet.kind) ||
          (packet.task === scope.task && packet.kind === scope.kind)) return false
        const next = [slug(packet.task), packet.kind, packet.revision].join('/')
        if (identity && identity !== next) return false
        identity = next
        found = true
      }
      return found
    } catch { return false }
  }

  /**
   * Inspect unresolved assignments, including v0.3 packets without task metadata.
   * A failure marker survives subsequent edits to the work or the response.
   * @param {{id:string, task:string, kind:string}} [scope]
   */
  dispatches(scope) {
    const dir = base + '/dispatch'
    if (!this.has(dir)) return []
    const closed = new Set(this.ids('reviews'))
    const ids = readdirSync(this.path(dir), { withFileTypes: true })
      .filter(entry => entry.isDirectory() || entry.isSymbolicLink())
      .map(entry => entry.name).filter(id => id !== scope?.id &&
        (!closed.has(id) || this.has(dir + '/' + id + '/failure.json'))).sort()
    const rows = []
    for (const id of ids) {
      let task, kind, attempt
      try {
        const prefix = dir + '/' + slug(id) + '/'
        const manifest = this.json(prefix + 'manifest.json')
        const { roles, revision } = manifest
        expect(id === manifest.id && filled(revision) && array(roles) && roles.length <= 5 &&
          validIdList(roles), 'Invalid dispatch manifest')
        const meta = manifest.task === undefined ? this.json(prefix + roles[0] + '/packet.json') : manifest
        task = slug(meta.task)
        kind = meta.kind
        attempt = manifest.attempt ?? 0
        expect(kinds.has(kind) && Number.isInteger(attempt) && attempt >= 0 && attempt <= 2, 'Invalid dispatch scope')
        if (scope && (task !== scope.task || kind !== scope.kind)) continue
        const failure = prefix + 'failure.json'
        if (this.has(failure)) {
          const stored = this.json(failure)
          if (manifest.attempt === undefined) attempt = stored.attempt
          expect(Number.isInteger(attempt) && attempt >= 0 && attempt <= 2 && stored.id === id && stored.revision === revision && stored.task === task &&
            stored.kind === kind && stored.attempt === attempt && array(stored.assignments) &&
            stored.assignments.length === roles.length && stored.assignments.every((a, i) =>
              a.role === roles[i] && ['pending', 'fail', 'pass', 'blocked'].includes(a.state)) &&
            stored.assignments.some(a => a.state === 'fail'), 'Invalid recorded failure')
          rows.push({ id, task, kind, attempt, state: attempt === 2 ? 'escalated' : 'rework', assignments: stored.assignments })
          continue
        }
        let subject
        const assignments = roles.map(role => {
          const path = prefix + role + '/'
          const packet = this.json(path + 'packet.json')
          expect(packet.id === id && packet.task === task && packet.kind === kind && packet.role === role &&
            packet.revision === revision && packet.resultPath === path + 'result.json' &&
            packet.evidenceDir === path + 'evidence', 'Packet disagrees with dispatch manifest')
          subject ??= packet.subject
          expect(subject.digest === packet.subject.digest, 'Reviewers received different revisions')
          const state = this.has(packet.resultPath) ? this.response(packet).verdict : 'pending'
          return { role, state }
        })
        const states = assignments.map(a => a.state)
        const state = states.includes('fail') ? (attempt === 2 ? 'escalated' : 'rework') :
          states.includes('blocked') ? 'blocked' : 'pending'
        if (!scope && state === 'pending') this.match(subject, 'Assigned material')
        rows.push({ id, task, kind, attempt, state, assignments })
      } catch (error) {
        if (scope && this.unrelatedDispatch(id, scope)) continue
        rows.push({ id, task, kind, attempt, state: 'blocked', reason: error.code ? 'Missing or inaccessible assignment' : error.message })
      }
    }
    return rows
  }

  status() {
    const reviews = this.ids('reviews').map(id => {
      try {
        const r = this.gate(id)
        return { id, kind: r.kind, state: 'current' }
      } catch (error) {
        return { id, state: 'paused', reason: error.code === 'ENOENT' ? 'Missing decision, review or file' : error.message }
      }
    })
    return { reviews, dispatch: this.dispatches(), recall: this.recall() }
  }
}

function main(args) {
  const [op, ...rest] = args
  const i = rest.indexOf('--root')
  const root = i < 0 ? process.cwd() : rest.splice(i, 2)[1]
  expect(filled(root), 'Supply --root DIR')
  const records = new Records(root)
  if (op === 'snapshot') return records.snapshot(rest)
  if (op === 'recall') return records.recall(rest)
  if (op === 'status') return records.status()
  if (['check', 'gate'].includes(op) && rest.length === 1) {
    const r = op === 'gate' ? records.gate(rest[0]) : records.review(rest[0])
    return { id: r.id, kind: r.kind, digest: r.subject.digest, review: hash(records.read(base + '/reviews/' + r.id + '.json')), current: true }
  }
  fail('Use snapshot FILE..., check ID, gate ID, status or recall [TERM...] [--root DIR]')
}

if (process.argv[1] && import.meta.url.endsWith('/records.mjs') && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(main(process.argv.slice(2)), null, 2)) }
  catch (error) { console.error(error.code || error.message); process.exitCode = 1 }
}
