// Optional, read-only locator. Emit only predefined labels, never names from disk.
import { lstatSync, opendirSync } from 'node:fs'
import { join, resolve } from 'node:path'

const limits = { directories: 96, entriesPerDirectory: 512 }
const groups = new Set(['apps', 'clients', 'packages', 'projects', 'services', 'tools', 'modules'])
const exclude = /^(?:\.|node_modules$|dist$|target$|out$|build$|vendor$|coverage$|cache$|venv$|__pycache__$)|secret|credential|token|password|private|backup|vault|certificat|(?:^|[-_.])(?:env|keys?|certs?|data|logs?|dumps?|tmp|prod|production)(?:$|[-_.])/i
const markers = new Map()
function mark(label, names) {
  for (const name of names.split(' ')) markers.set(name, label)
}
mark('instructions', 'AGENTS.md CLAUDE.md GEMINI.md')
mark('readme', 'README README.md README.rst')
mark('workspace', 'pnpm-workspace.yaml nx.json turbo.json lerna.json go.work')
mark('manifest:node', 'package.json')
mark('manifest:python', 'pyproject.toml setup.py requirements.txt')
mark('manifest:go', 'go.mod')
mark('manifest:rust', 'Cargo.toml')
mark('manifest:jvm', 'pom.xml build.gradle build.gradle.kts')
mark('manifest:swift', 'Package.swift')
mark('manifest:dart', 'pubspec.yaml')
mark('manifest:ruby', 'Gemfile')
mark('manifest:php', 'composer.json')
mark('entry:web', 'index.html')
mark('contract:api', 'openapi.json openapi.yaml openapi.yml swagger.json schema.graphql')
mark('browser-tests', 'playwright.config.ts playwright.config.js cypress.config.js cypress.config.ts')
const folders = new Map([
  ['src', 'source'], ['app', 'application'], ['docs', 'docs'], ['lib', 'library'],
  ['tests', 'tests'], ['test', 'tests'], ['e2e', 'tests'], ['__tests__', 'tests'],
  ['api', 'api'], ['cmd', 'commands'], ['cli', 'commands'], ['bin', 'commands'],
  ['routes', 'routes'], ['pages', 'pages'], ['components', 'components'],
  ['tokens', 'tokens'], ['design', 'design'], ['.storybook', 'storybook'],
  ['.design-loop', 'local-memory'], ['android', 'android'], ['ios', 'ios']
])
const memory = new Map([
  ['PRODUCT.md', 'memory:product'], ['DESIGN.md', 'memory:design'],
  ['context.md', 'legacy:context']
])

function inventory(root) {
  if (!lstatSync(root).isDirectory()) throw new Error('Invalid root')
  const signals = new Set()
  const candidates = []
  const coverage = { directories: 0, entries: 0, truncated: false, unreadable: 0 }

  // Bound enumeration even for very wide directories. Never follow directory links.
  function entries(dir) {
    if (coverage.directories >= limits.directories) {
      coverage.truncated = true
      return []
    }
    coverage.directories++
    const rows = []
    let handle
    try {
      if (!lstatSync(dir).isDirectory()) return rows
      handle = opendirSync(dir)
      for (let row; (row = handle.readSync());) {
        if (rows.length === limits.entriesPerDirectory) {
          coverage.truncated = true
          break
        }
        rows.push(row)
        coverage.entries++
      }
    } catch {
      if (dir === root) throw new Error('Unreadable root')
      coverage.unreadable++
    } finally {
      handle?.closeSync()
    }
    return rows.sort((a,b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
  }

  function collect(rows, into) {
    for (const row of rows) {
      const label = row.isDirectory() ? folders.get(row.name) : row.isFile() ? markers.get(row.name) : null
      if (label) into.add(label)
    }
  }

  function inspectMemory() {
    const dir = join(root, '.design-loop')
    for (const row of entries(dir)) {
      if (row.isFile() && memory.has(row.name)) signals.add(memory.get(row.name))
      if (row.isDirectory() && row.name === 'design' &&
          entries(join(dir, 'design')).some(file => file.isFile() && file.name === 'system.md')) {
        signals.add('legacy:system')
      }
    }
  }

  function candidate(dir, group) {
    const found = new Set()
    collect(entries(dir), found)
    if (![...found].some(s => /^(manifest:|entry:|contract:|local-memory$)/.test(s))) return
    candidates.push({ id: 'candidate-' + (candidates.length + 1), group, signals: [...found].sort() })
  }

  const rows = entries(root)
  collect(rows, signals)
  if (signals.has('local-memory')) inspectMemory()
  const eligible = row => row.isDirectory() && !exclude.test(row.name)
  // Prefer conventional workspace folders before any other direct children.
  for (const row of rows.filter(row => eligible(row) && groups.has(row.name))) {
    signals.add('group:' + row.name)
    const dir = join(root, row.name)
    for (const child of entries(dir).filter(eligible)) candidate(join(dir, child.name), row.name)
  }
  for (const row of rows.filter(row => eligible(row) && !groups.has(row.name))) {
    candidate(join(root, row.name), 'direct')
  }
  return { version: 1, scope: 'selected-root', signals: [...signals].sort(), candidates, coverage, limits }
}

const args = process.argv.slice(2)
const usage = 'Usage: node inventory.mjs [--root DIR]'
if (args.length === 1 && args[0] === '--help') {
  console.log(usage)
} else if (args.length && (args.length !== 2 || args[0] !== '--root' || !args[1] || args[1].startsWith('--'))) {
  console.error(usage)
  process.exitCode = 2
} else {
  try {
    console.log(JSON.stringify(inventory(resolve(args[1] ?? '.')), null, 2))
  } catch {
    console.error('Inventory unavailable. Choose a readable, non-symlink directory.')
    process.exitCode = 1
  }
}
