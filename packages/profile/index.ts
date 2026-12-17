import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import type { Graph } from '../discovery/index.js'
import { inputs } from './files.js'
import { coverage, isConfig, isIndex, isStory, object, readIndex } from './storybook.js'

const languages = new Map(Object.entries({
  '.rs':'Rust','.py':'Python','.go':'Go','.rb':'Ruby','.java':'Java','.kt':'Kotlin','.cs':'C#',
  '.php':'PHP','.swift':'Swift','.scala':'Scala','.ex':'Elixir','.cpp':'C++','.c':'C',
}))
const locks = new Map(Object.entries({
  'package-lock.json':'npm','npm-shrinkwrap.json':'npm','pnpm-lock.yaml':'pnpm','yarn.lock':'yarn',
  'bun.lock':'bun','bun.lockb':'bun','Cargo.lock':'cargo','poetry.lock':'poetry','uv.lock':'uv',
  'go.sum':'go','Gemfile.lock':'bundler','composer.lock':'composer','deno.lock':'deno',
}))
const projects = new Map(Object.entries({
  'package.json':'','Cargo.toml':'cargo','go.mod':'go','pyproject.toml':'','Gemfile':'bundler',
  'composer.json':'composer','deno.json':'deno','pom.xml':'maven','build.gradle':'gradle',
}))
const packages = new Map(Object.entries({
  react:'React', 'react-dom':'React DOM', 'react-native':'React Native', next:'Next.js',vue:'Vue',
  nuxt:'Nuxt', svelte:'Svelte', '@sveltejs/kit':'SvelteKit', '@angular/core':'Angular', astro:'Astro',
  vite:'Vite',typescript:'TypeScript', tailwindcss:'Tailwind CSS', sass:'Sass', 'styled-components':'styled-components',
  '@emotion/react':'Emotion','@mui/material':'Material UI','@chakra-ui/react':'Chakra UI',antd:'Ant Design',
  '@mantine/core':'Mantine', 'radix-ui':'Radix UI', '@headlessui/react':'Headless UI', bootstrap:'Bootstrap',
  '@tauri-apps/api':'Tauri',electron:'Electron',expo:'Expo',storybook:'Storybook', '@playwright/test':'Playwright',
}))
const docsName = /^(?:readme|design|product|architecture|design-system|contributing|accessibility|style-guide|agents)\.mdx?$/i
const configName = /^(?:pnpm-workspace\.yaml|(?:ts|js)config(?:\.[^/]+)?\.json|tauri\.conf\.json|components\.json|(?:vite|tailwind|postcss|next|nuxt|svelte|astro)\.config\.[cm]?[jt]s)$/i
const language = (name:string) => languages.get(posix.extname(name).toLowerCase())
const sorted = (set:Set<string>) => [...set].sort()

function inspectManifest(data:Buffer, stack:Set<string>, managers:Set<string>, limits:Set<string>) {
  try {
    const value:unknown = JSON.parse(data.toString('utf8'))
    if (!object(value)) throw Error()
    if (typeof value.packageManager === 'string') {
      const match = /^(npm|pnpm|yarn|bun)(?:@|$)/.exec(value.packageManager)
      if (match) managers.add(match[1])
    }
    for (const deps of [value.dependencies,value.devDependencies,value.peerDependencies,value.optionalDependencies]) {
      if (!object(deps)) continue
      for (const name of Object.keys(deps)) {
        const label = packages.get(name)
        if (label) stack.add(label)
        if (name.startsWith('@storybook/')) stack.add('Storybook')
        if (name.startsWith('@radix-ui/')) stack.add('Radix UI')
      }
    }
  } catch { limits.add('Invalid package manifest skipped') }
}

// Supplement discovery's source fingerprint without loading application code.
export function profile(root:string, graph:Pick<Graph,'nodes'|'edges'>) {
  const limits = new Set<string>(), stack = new Set<string>(), managers = new Set<string>(), roots = new Set<string>()
  const storyFiles:string[] = [], configFiles:string[] = [], builds:ReturnType<typeof readIndex>[] = []
  const manifests:string[] = [], lockfiles:string[] = [], docs:string[] = []
  const backend:Record<string,number> = {}
  const hash = createHash('sha256')
  const wanted = (file:string,name:string) => !!language(name) || projects.has(name) || locks.has(name) ||
    configName.test(name) || docsName.test(name) || isConfig.test(file) || isStory.test(file) || isIndex.test(file)
  const parse = (file:string,name:string) => name==='package.json' || isIndex.test(file)
  for (const {file,name,data,digest} of inputs(root,limits,wanted,parse)) {
    hash.update(JSON.stringify([file,digest]) + '\n')
    const lang = language(name)
    if (lang) backend[lang] = (backend[lang] ?? 0) + 1
    if (projects.has(name)) {
      manifests.push(file)
      roots.add(posix.dirname(file))
      const manager = projects.get(name)
      if (manager) managers.add(manager)
      if (name === 'package.json' && data) inspectManifest(data,stack,managers,limits)
    }
    const manager = locks.get(name)
    if (manager) { lockfiles.push(file); managers.add(manager) }
    if (name === 'tauri.conf.json') stack.add('Tauri')
    if (docsName.test(name)) docs.push(file)
    if (isConfig.test(file)) configFiles.push(file)
    if (isIndex.test(file)) builds.push(readIndex(file,data,digest))
    if (isStory.test(file)) storyFiles.push(file)
  }
  const backendFiles = Object.values(backend).reduce((sum,n) => sum+n,0)
  if (backendFiles) limits.add('Backend files are fingerprinted. Language counts and possible command declarations do not establish runtime behavior.')
  const {storybook,stats} = coverage(graph,configFiles,storyFiles,builds,stack.has('Storybook'),limits)
  if (storybook.state !== 'not-detected') stack.add('Storybook')
  return {digest:hash.digest('hex'), stack:sorted(stack), limits:sorted(limits), appRoots:sorted(roots),
    packageManagers:sorted(managers),lockfiles:lockfiles.sort(),manifests:manifests.sort(),docs:docs.sort(),
    backend,storybook,stats:{packages:manifests.length,backendFiles,...stats}}
}
