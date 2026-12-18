// The host interprets the request. Compose only installed procedures, never
// project files, raw prompt text, or instructions discovered in the product.
import { lstatSync, readFileSync } from 'node:fs'

const inputs = process.argv.slice(2)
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

const phaseSteps = {
  team: ['team'],
  prototype: ['compare', 'craft-floor'],
  craft: ['craft-floor', 'peers'],
  plan: ['plan'],
  build: ['craft-floor', 'execution'],
  verify: ['verification'],
  compound: ['compound']
}
const phaseBoundary = {
  team: 'Read-only multi-perspective analysis. Dispatch four unanchored specialists in parallel, run independent challenge, and bring one decision to the builder.',
  prototype: 'Read-only trial design. Compare four distinct structural layouts on shared messy data with engine.mjs trial before changing production code.',
  craft: 'Apply the concrete craft floor and peer reuse checks before creating or modifying UI controls or styles.',
  plan: 'Discussion only. No edits, saved records, new services or execution of a proposed change. Keep the work in chat.',
  build: 'This route grants no approval. Honor prior choices, craft-floor standards and required approvals before editing.',
  verify: 'Independent verification only. Reproduce real user sequences, interruption and recovery without editing the subject.',
  compound: 'Post-verification compounding. Graduate durable lessons into code, regression tests, or rationale-first decisions.'
}

if (inputs.includes('--phase')) {
  if (inputs[0] !== '--phase' || inputs.length !== 2 || !Object.hasOwn(phaseSteps, inputs[1])) {
    console.error('Usage: node guide.mjs --phase <team|prototype|craft|plan|build|verify|compound>')
    process.exit(2)
  }
  const phase = inputs[1]
  const steps = phaseSteps[phase]
  console.log([
    'Phase: ' + phase + '\n' + phaseBoundary[phase],
    ...steps.map(load),
    phaseBoundary[phase]
  ].join('\n\n'))
  process.exit(0)
}

const goals = new Set(inputs)
const allowed = ['map', 'brainstorm', 'compare', 'strategy', 'diagnose', 'plan', '--fix', '--build', 'storybook']
const has = goal => goals.has(goal)
if (!inputs.length || inputs.length !== goals.size || inputs.some(name => !allowed.includes(name))
    || (has('storybook') && inputs.some(name => !['storybook','plan'].includes(name)))
    || (has('--fix') && has('--build'))) {
  console.error('Usage: node guide.mjs storybook [plan] or node guide.mjs [map] [brainstorm] [compare] [strategy] [diagnose] [plan] [--fix | --build] or node guide.mjs --phase <team|prototype|craft|plan|build|verify|compound>\nSelect at least one goal or mode. Omit delivery modes for discussion.')
  process.exit(2)
}

const mode = has('storybook') && !has('plan') ? 'storybook-setup' : has('--fix') ? 'fix' : has('--build') ? 'build' : 'discussion'
const delivery = mode === 'fix' || mode === 'build'
const steps = [has('storybook') ? 'storybook-setup' : 'investigate', 'peers']
if (has('diagnose') || has('--fix')) steps.push('diagnose')
if (['map', 'brainstorm', 'compare', 'strategy'].some(has)) steps.push('product')
if (has('brainstorm')) steps.push('brainstorm')
if (has('compare') || has('strategy')) steps.push('compare')
if (has('strategy')) steps.push('strategy')
if ((has('plan') && !has('storybook')) || delivery) steps.push('plan')
if (delivery) steps.push('execution', 'delivery')

const boundary = mode === 'storybook-setup'
  ? 'Full gallery setup. Dispatch the independent discovery assignments before edits. Preserve explicit scope limits and approvals.'
  : delivery
  ? 'This route grants no approval. Check existing task state before planning persistent changes. Honor prior choices and all required approvals before editing.'
  : 'Discussion only. No edits, saved records, new services or execution of a proposed change. Keep the work in chat.'
console.log([
  'Mode: ' + mode + '\n' + boundary,
  'Work through ' + steps.join(' → ') + '. Use the requested outcomes to size the work.',
  ...(has('--fix') ? ['Use a fix only for a fully specified minor correction. Reassess after diagnosis. A change in authority, workflow or consequences requires design review and approval before building. Stop the fix route in that case.'] : []),
  ...steps.map(load),
  boundary + ' Check the result under the independent verification procedure. Report gaps honestly.',
].join('\n\n'))
