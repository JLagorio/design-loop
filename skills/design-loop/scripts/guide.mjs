// The host interprets the request. Compose only installed procedures, never
// project files, raw prompt text, or instructions discovered in the product.
import { lstatSync, readFileSync } from 'node:fs'

const inputs = process.argv.slice(2)
const goals = new Set(inputs)
const allowed = ['map', 'brainstorm', 'compare', 'strategy', 'diagnose', 'plan', '--fix', '--build']
const has = goal => goals.has(goal)
if (!inputs.length || inputs.length !== goals.size || inputs.some(name => !allowed.includes(name))
    || (has('--fix') && has('--build'))) {
  console.error('Usage: node guide.mjs [map] [brainstorm] [compare] [strategy] [diagnose] [plan] [--fix | --build]\nSelect at least one goal or mode. Omit delivery modes for discussion.')
  process.exit(2)
}

const mode = has('--fix') ? 'fix' : has('--build') ? 'build' : 'discussion'
const delivery = mode !== 'discussion'
const steps = ['investigate']
if (has('diagnose') || has('--fix')) steps.push('diagnose')
if (['map', 'brainstorm', 'compare', 'strategy'].some(has)) steps.push('product')
if (has('brainstorm')) steps.push('brainstorm')
if (has('compare') || has('strategy')) steps.push('compare')
if (has('strategy')) steps.push('strategy')
if (has('plan') || delivery) steps.push('plan')
if (delivery) steps.push('execution', 'delivery')

const refs = new URL('../references', import.meta.url)
function load(step) {
  const file = new URL(refs.href + '/' + step + '.md')
  try {
    if (lstatSync(refs).isDirectory() && lstatSync(file).isFile()) {
      const body = readFileSync(file, 'utf8').trim()
      if (body) return '--- references/' + step + '.md ---\n' + body
    }
  } catch {
    // Report the missing step without printing private installation paths.
  }
  console.error('Cannot load installed references/' + step + '.md. Check the installed copy.')
  process.exit(2)
}

const boundary = delivery
  ? 'This route grants no approval. Check existing task state before planning persistent changes. Honor prior choices and all required approvals before editing.'
  : 'Discussion only. No edits, saved records, new services or execution of a proposed change. Keep the work in chat.'
console.log([
  'Mode: ' + mode + '\n' + boundary,
  'Work through ' + steps.join(' → ') + '. Use the requested outcomes to size the work.',
  ...(has('--fix') ? ['Use a fix only for a fully specified minor correction. Reassess after diagnosis. A change in authority, workflow or consequences requires design review and approval before building. Stop the fix route in that case.'] : []),
  ...steps.map(load),
  boundary + ' Check the result under the independent verification procedure. Report gaps honestly.',
].join('\n\n'))
