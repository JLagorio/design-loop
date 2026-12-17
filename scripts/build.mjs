import { build } from 'esbuild'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const result = await build({
  absWorkingDir: root, entryPoints:['apps/cli/index.ts'], bundle:true,
  write:false, platform:'node', format:'esm', target:'node22', minify:true, charset:'ascii',
  legalComments:'none', metafile:true,
  banner:{js:`// Generated from apps/cli/index.ts. See THIRD-PARTY-NOTICES.txt for bundled licenses.
import {createRequire as dlRequire} from 'node:module';const require=dlRequire(import.meta.url);`}
})

const modules = new Set()
for (const path of Object.keys(result.metafile.inputs)) {
  const match = path.match(/^(.+\/)?node_modules\/(?:@[^/]+\/)?[^/]+/)
  if (match) modules.add(match[0])
}
const licenses = [...modules].sort().map(path => {
  const dir = join(root,path)
  const pkg = JSON.parse(readFileSync(join(dir,'package.json'),'utf8'))
  const file = readdirSync(dir).find(f=>/^licen[sc]e(?:\.\w+)?$/i.test(f))
  if (!file) throw Error('License missing for '+path)
  return [pkg.name + ' ' + pkg.version, readFileSync(join(dir,file),'utf8').trim()].join('\n\n')
})
const bundle = result.outputFiles[0].text
for (const [name,text] of [
  ['engine.mjs',bundle],
  ['THIRD-PARTY-NOTICES.txt',licenses.join('\n\n'+'-'.repeat(64)+'\n\n').replace(/[ \t]+$/gm,'')+'\n']
]) {
  const file = join(root,'skills/design-loop/scripts',name)
  if (process.argv.includes('--check')) {
    if (readFileSync(file,'utf8')!==text) throw Error('Run npm run build to refresh '+name)
  } else writeFileSync(file,text)
  console.log(name+' · '+Buffer.byteLength(text)+' bytes · '+(process.argv.includes('--check')?'current':'built'))
}
