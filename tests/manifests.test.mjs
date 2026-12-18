import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const skillsRoot = join(root, 'skills')
const expectedSkills = [
  'design-loop',
  'dl-explore',
  'dl-trial',
  'dl-craft',
  'dl-plan',
  'dl-build',
  'dl-verify',
  'dl-compound',
  'dl-init',
  'dl-storybook'
]

function walkMarkdown(dir) {
  const results = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) results.push(...walkMarkdown(full))
    else if (entry.name.endsWith('.md')) results.push(full)
  }
  return results
}

test('all manifests match 3.0.0 and root plugin.json omits $schema', () => {
  const rootPlugin = JSON.parse(readFileSync(join(root, 'plugin.json'), 'utf8'))
  assert.equal('$schema' in rootPlugin, false, 'Root plugin.json must not include $schema')

  const manifests = [
    'package.json',
    'plugin.json',
    '.claude-plugin/plugin.json',
    '.cursor-plugin/plugin.json',
    '.antigravity-plugin/plugin.json',
    'gemini-extension.json'
  ]
  for (const rel of manifests) {
    const full = join(root, rel)
    assert.ok(existsSync(full), `Missing manifest ${rel}`)
    const parsed = JSON.parse(readFileSync(full, 'utf8'))
    assert.equal(parsed.version, '3.0.0', `Manifest ${rel} version must be 3.0.0`)
  }
})

test('all 10 skill folders exist, stay compact under CRLF, have valid frontmatter, and resolve links in-bundle', () => {
  for (const skill of expectedSkills) {
    const skillDir = join(skillsRoot, skill)
    const entryPath = join(skillDir, 'SKILL.md')
    assert.ok(existsSync(entryPath), `Missing SKILL.md for ${skill}`)

    const skillText = readFileSync(entryPath, 'utf8')
    const crlfBytes = Buffer.byteLength(skillText.replace(/\r?\n/g, '\r\n'), 'utf8')
    assert.ok(crlfBytes < 7600, `${skill}/SKILL.md CRLF bytes (${crlfBytes}) must stay under 7600`)
    assert.match(skillText, new RegExp(`^---[\\s\\S]*?name:\\s*${skill}\\b[\\s\\S]*?description:\\s*.+`, 'm'))

    const mdFiles = walkMarkdown(skillDir)
    assert.ok(mdFiles.length >= 2, `Expected references inside ${skill}`)
    for (const file of mdFiles) {
      const body = readFileSync(file, 'utf8')
      const stripped = body.replace(/```[\s\S]*?```/g, '')
      for (const match of stripped.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
        const rawTarget = match[1].trim()
        if (/^(?:https?:|mailto:|#)/i.test(rawTarget)) continue
        const target = rawTarget.split('#')[0]
        if (!target) continue
        const resolved = resolve(dirname(file), target)
        assert.ok(
          resolved.startsWith(skillDir + '/') || resolved === skillDir,
          `Out-of-bundle relative link ${rawTarget} in ${file}`
        )
        assert.ok(existsSync(resolved), `Broken relative link ${rawTarget} in ${file}`)
        assert.equal(lstatSync(resolved).isSymbolicLink(), false, `Symlinked target ${rawTarget} in ${file}`)
      }
    }
  }
})

test('all five specialist agents exist, disallow edits, and forbid recursive dispatch', () => {
  const expected = [
    'product-strategist.md',
    'user-researcher.md',
    'interaction-designer.md',
    'staff-engineer.md',
    'independent-challenger.md'
  ]
  for (const file of expected) {
    const full = join(skillsRoot, 'design-loop/agents', file)
    assert.ok(existsSync(full), `Missing specialist agent ${file}`)
    const body = readFileSync(full, 'utf8')
    assert.match(body, /disallowed-tools:\s*\[Write,\s*Edit,\s*NotebookEdit\]/)
    assert.match(body, /## You Do Not Dispatch Subagents/)
  }
})
