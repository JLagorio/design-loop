import { execFileSync } from 'node:child_process'
import { lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { engineJson } from '../../design-loop/scripts/engine-json.mjs'

const engine = fileURLToPath(new URL('../../design-loop/scripts/engine.mjs', import.meta.url))
const templatePath = fileURLToPath(new URL('../templates/trial-spec.template.json', import.meta.url))

const { values } = parseArgs({
  options: {
    root: { type: 'string' },
    slug: { type: 'string' },
    out: { type: 'string' },
    storybook: { type: 'string' },
    build: { type: 'boolean', default: false }
  }
})

function canonicalRoot(input) {
  const dir = resolve(input || process.cwd())
  if (!lstatSync(dir).isDirectory()) throw new Error('Expected a directory root')
  return realpathSync(dir)
}

function safeRel(raw) {
  const rel = String(raw || '').replaceAll('\\', '/').replace(/^\.\//, '')
  if (!rel || isAbsolute(rel) || rel.split('/').some(p => !p || p === '.' || p === '..')) {
    throw new Error('Choose a safe project-relative output path')
  }
  return rel
}

const root = canonicalRoot(values.root)
const spec = JSON.parse(readFileSync(templatePath, 'utf8'))
if (values.slug && /^[a-z0-9-]{2,48}$/i.test(values.slug)) {
  spec.slug = values.slug.toLowerCase()
}

// The trial's own CSS tokens work without this, so a failed scan is reported and
// does not stop the build. null means the tokens were not counted.
const design = await engineJson(['design', '--root', root])
const issues = design.error ? [`design check did not run: ${design.error}`] : []
const projectTokensCount = design.error ? null : (design.value.tokens?.length ?? 0)

const outRel = safeRel(values.out || `.design-loop/reports/${spec.slug}.trial-spec.json`)
const absSpec = join(root, outRel)

let built = null
if (values.build) {
  mkdirSync(dirname(absSpec), { recursive: true, mode: 0o700 })
  writeFileSync(absSpec, JSON.stringify(spec, null, 2) + '\n', { mode: 0o600 })
  const args = [engine, 'trial', '--input', outRel, '--root', root, '--write', '--json']
  if (values.storybook) args.push('--storybook', safeRel(values.storybook))
  built = JSON.parse(execFileSync(process.execPath, args, { encoding: 'utf8', timeout: 15000 }))
}

console.log(JSON.stringify({
  ok: true,
  issues,
  slug: spec.slug,
  specPath: outRel,
  specWritten: values.build,
  projectTokensDetected: projectTokensCount,
  trial: built ?? { preview: true, items: spec.items.length, activeId: spec.activeId }
}, null, 2))

