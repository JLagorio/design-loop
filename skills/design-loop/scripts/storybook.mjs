#!/usr/bin/env node
// Inventory only. Never import project code, execute package scripts, or open paths from the index.
import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

const help = `Usage: node storybook.mjs [--root DIR] [--index PATH] [--base DIR] [--expect ID]... [--json]
  --root DIR    Application or workspace to inventory (default current directory)
  --index PATH  Read a local Storybook index.json. No build or network access.
  --base DIR    Directory used for the build's relative import paths (default root)
  --expect ID   Require this exact story ID in the supplied index. Repeat for more.
  --json        Print structured JSON instead of a readable report
Index and base paths must be inside --root. Exit 0 for inventory, 1 for an absent
requested story, 2 for invalid input. No exit code proves rendering or test results.`;

const ignored = new Set([
  'build', 'coverage', 'dist', 'node_modules', 'out', 'storybook-static', 'target',
  'vendor', 'venv', '__pycache__', 'secrets', 'keys', 'credentials', 'vault',
]);
const storySuffix = /\.(?:stories|story)\.(?:[cm]?[jt]sx?|svelte|vue|mdx)$/i;
const componentFile = /^(?:[A-Z][\w-]*\.[jt]sx|[\w-]+\.component\.ts|[\w-]+\.(?:svelte|vue))$/;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const relative = (root, file) => path.relative(root, file).split(path.sep).join('/') || '.';

function localPath(root, name) {
  const file = path.resolve(root, name);
  const rel = path.relative(root, file);
  if (path.isAbsolute(rel) || rel.split(path.sep)[0] === '..') {
    throw new Error('Use an index and base inside the selected root');
  }
  let current = root;
  for (const part of rel.split(path.sep)) {
    current = path.join(current, part);
    if (lstatSync(current).isSymbolicLink()) throw new Error('Choose a path without symlinks');
  }
  return file;
}

function readJson(file) {
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size > 64 * 1024 * 1024) {
    throw new Error(`Expected a regular JSON file up to 64 MiB at ${file}`);
  }
  const bytes = readFileSync(file);
  try {
    return { data: JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, '')), bytes };
  } catch {
    // Parser diagnostics can include arbitrary contents from package.json.
    throw new Error(`Invalid JSON in ${file}`);
  }
}

function inventory(root) {
  const source = { configFiles: [], packages: [], storyFiles: [], skippedSymlinks: 0, skippedDirectories: 0 };
  const components = [];
  const directories = [root];
  while (directories.length) {
    const current = directories.pop();
    for (const item of readdirSync(current, { withFileTypes: true })) {
      const file = path.join(current, item.name);
      if (item.isSymbolicLink()) {
        source.skippedSymlinks++;
      } else if (item.isDirectory()) {
        if (ignored.has(item.name) || (item.name.startsWith('.') && item.name !== '.storybook')) {
          source.skippedDirectories++;
        } else directories.push(file);
      } else if (item.isFile()) {
        const name = relative(root, file);
        if (item.name === 'package.json') {
          const { data } = readJson(file);
          if (!isObject(data)) throw new Error(`Expected an object in ${name}`);
          const deps = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']
            .flatMap(key => Object.keys(data[key] ?? {}))
            .filter(key => key === 'storybook' || key.startsWith('@storybook/'));
          const scripts = Object.entries(data.scripts ?? {})
            .filter(([key, value]) => /storybook/i.test(key) ||
              (typeof value === 'string' && /\bstorybook\b/i.test(value)))
            .map(([key]) => key).sort();
          if (deps.length || scripts.length) {
            source.packages.push({ file: name, dependencies: [...new Set(deps)].sort(), scripts });
          }
        } else if (/(^|\/)\.storybook\/(main|preview|manager)\.[cm]?[jt]sx?$/.test(name)) {
          source.configFiles.push(name);
        } else if (storySuffix.test(name)) {
          source.storyFiles.push(name);
        } else if (componentFile.test(item.name)) {
          components.push(name);
        }
      }
    }
  }
  source.storyFiles.sort();
  source.configFiles.sort();
  source.packages.sort((a, b) => a.file.localeCompare(b.file, 'en'));
  const adjacent = new Set(source.storyFiles.map(file => file.replace(storySuffix, '')));
  source.possibleGaps = components.filter(file =>
    !adjacent.has(file.replace(/\.[^.]+$/, '')) &&
    !adjacent.has(file.replace(/\.component\.ts$/, ''))
  ).sort();
  return source;
}

function compare(root, file, base, expected, source) {
  const { data, bytes } = readJson(file);
  if (!isObject(data) || ![4, 5].includes(data.v) || !isObject(data.entries)) {
    throw new Error('Expected a v4 or v5 index.json with an entries object');
  }
  const stories = [], docs = [], tests = [];
  const sources = new Set(source.storyFiles);
  const indexed = new Set(), unmatched = new Set();
  for (const id of Object.keys(data.entries).sort()) {
    const entry = data.entries[id];
    if (!isObject(entry) || !id.trim() || entry.id !== id ||
        !['story', 'docs'].includes(entry.type) ||
        (entry.type === 'story' && ![undefined, 'story', 'test'].includes(entry.subtype)) ||
        typeof entry.importPath !== 'string' || !entry.importPath.trim()) {
      throw new Error(`Invalid Storybook index entry ${id}`);
    }
    if (entry.type === 'docs') {
      docs.push(id);
    } else if (entry.subtype === 'test') {
      tests.push(id);
    } else {
      stories.push({ id, importPath: entry.importPath });
      // Compare path strings only. Virtual modules, alternate CSF names and aliases
      // need manual reconciliation. A suffix or basename match would be ambiguous.
      const key = relative(root, path.resolve(base, entry.importPath.replaceAll('\\', '/')));
      if (sources.has(key)) indexed.add(key);
      else unmatched.add(entry.importPath);
    }
  }
  const ids = new Set(stories.map(story => story.id));
  return {
    file: relative(root, file), version: data.v, base: relative(root, base),
    sha256: createHash('sha256').update(bytes).digest('hex'),
    stories, docs, tests, expected,
    missingExpected: expected.filter(id => !ids.has(id)),
    sourceWithoutIndexedStory: source.storyFiles.filter(name => !indexed.has(name)),
    unmatchedStoryImports: [...unmatched].sort(),
  };
}

function display({ source, index }) {
  const group = (label, values) => {
    console.log(`${label} (${values.length})`);
    for (const value of values) console.log('  ' + JSON.stringify(value));
  };
  console.log('Source inventory · filename heuristics only');
  group('Storybook configuration', source.configFiles);
  group('Storybook dependencies and script names', source.packages);
  group('Possible story files', source.storyFiles);
  group('Possible components without an adjacent same-name story', source.possibleGaps);
  console.log('Skipped symlinks', source.skippedSymlinks);
  console.log('Skipped directories', source.skippedDirectories);
  if (index) {
    console.log(`\nIndex v${index.version} · SHA-256 ${index.sha256}`);
    group('Indexed stories', index.stories);
    group('Documentation IDs', index.docs);
    group('Test-only IDs', index.tests);
    group('Source files without an indexed story', index.sourceWithoutIndexedStory);
    group('Unmatched story imports', index.unmatchedStoryImports);
    group('Missing requested story IDs', index.missingExpected);
  } else {
    console.log('\nNo index supplied. Story inclusion is unknown.');
  }
  console.log('Inventory only. Build freshness, rendering, interactions and accessibility are unverified.');
}

function main() {
  const { values } = parseArgs({ options: {
    root: { type: 'string' }, index: { type: 'string' }, base: { type: 'string' },
    expect: { type: 'string', multiple: true }, json: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) return console.log(help);
  const expected = [...new Set(values.expect)].sort();
  if ([values.root, values.index, values.base, ...expected].some(v => v !== undefined && !v.trim())) {
    throw new Error('Paths and requested story IDs must be nonempty');
  }
  if (!values.index && (values.base || expected.length)) {
    throw new Error('--base and --expect require --index');
  }
  const root = path.resolve(values.root ?? '.');
  if (!lstatSync(root).isDirectory()) throw new Error('Choose a non-symlink directory for --root');
  const base = localPath(root, values.base ?? '.');
  if (!lstatSync(base).isDirectory()) throw new Error('Choose a directory for --base');
  const file = values.index && localPath(root, values.index);
  const source = inventory(root);
  const index = file ? compare(root, file, base, expected, source) : null;
  const report = { version: 1, source, index, verification: 'not-run' };
  if (values.json) console.log(JSON.stringify(report, null, 2));
  else display(report);
  if (index?.missingExpected.length) process.exitCode = 1;
}

try {
  main();
} catch (error) {
  console.error('Storybook inventory failed', JSON.stringify(error.message));
  process.exitCode = 2;
}
