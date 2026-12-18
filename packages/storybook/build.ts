import {createHash} from 'node:crypto'
import {spawn} from 'node:child_process'
import {closeSync,constants,fstatSync,lstatSync,mkdirSync,mkdtempSync,openSync,readFileSync,readSync,readdirSync,realpathSync,writeFileSync} from 'node:fs'
import {join,relative,resolve,sep} from 'node:path'
import {inventory,pathIn,within} from '../browser/static.js'
import {inspect,type BrowserOptions} from '../browser/index.js'

export const hash=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex')

export function folder(root:string,path:string) {
  let current=root
  for (const part of path.split('/')) {
    current=join(current,part)
    if (!lstatSync(current,{throwIfNoEntry:false})) mkdirSync(current,{mode:0o700})
    if (!lstatSync(current).isDirectory() || realpathSync(current)!==current) throw Error('Use local Storybook output directories without links.')
  }
  return current
}

export async function save(root:string,file:string,body:string,staged:boolean) {
  let path=file
  if (staged) {
    const dir='.design-loop/storybook/drafts'
    folder(root,dir)
    path=dir+'/'+hash(JSON.stringify([file,body])).slice(0,20)+'.txt'
  }
  const output=await pathIn(root,path,'new')
  if (staged && lstatSync(output,{throwIfNoEntry:false})) {
    const entry=await pathIn(root,path,'file')
    if (readFileSync(entry,'utf8')===body) return {path,reused:true}
  }
  try {writeFileSync(output,body,{flag:'wx',mode:0o600})}
  catch {throw Error('Could not create the new story or draft. Preserve any existing file.')}
  return {path,reused:false}
}

// An explicit build runs the approved project's local Storybook and therefore
// its config and plugins. Never call npm, resolve via the shell or install tools.
export async function compile(root:string) {
  const modules=await pathIn(root,'node_modules','directory')
  const dir=realpathSync(join(modules,'storybook'))
  if (!within(modules,dir) || dir===modules) throw Error('Use a project-local Storybook installation.')
  const manifest=JSON.parse(readFileSync(await pathIn(dir,'package.json','file'),'utf8'))
  const bin=typeof manifest.bin==='string' ? manifest.bin : manifest.bin?.storybook
  if (manifest.name!=='storybook' || typeof bin!=='string' || !/^\d+\.\d+\.\d+/.test(manifest.version))
    throw Error('Check the installed Storybook package.')
  const entry=await pathIn(dir,bin,'file')
  const cache=folder(root,'.design-loop/cache')
  const out=mkdtempSync(join(cache,'storybook-build-'))
  const build=relative(root,out).split(sep).join('/')
  const env:NodeJS.ProcessEnv={STORYBOOK_DISABLE_TELEMETRY:'1',CI:'true',NODE_ENV:'production'}
  for (const key of ['PATH','SystemRoot','TEMP','TMP','TMPDIR','LANG'])
    if (process.env[key]) env[key]=process.env[key]
  const log=createHash('sha256')
  let timedOut=false
  const code=await new Promise<number|null>((done,reject)=>{
    const child=spawn(process.execPath,[entry,'build','--disable-telemetry','--output-dir',out],{
      cwd:root,shell:false,env,stdio:['ignore','pipe','pipe'],windowsHide:true})
    const timeout=setTimeout(()=>{timedOut=true;child.kill('SIGKILL')},300_000)
    child.on('error',()=>{clearTimeout(timeout);reject(Error('Cannot launch the approved local Storybook.'))})
    child.stdout.on('data',data=>log.update(data))
    child.stderr.on('data',data=>log.update(data))
    child.on('close',value=>{clearTimeout(timeout);done(value)})
  })
  return {build,code,timedOut,outputDigest:log.digest('hex'),version:manifest.version as string}
}

// Include assets, not just index.json. Every file is streamed. Refuse links
// rather than hashing a different asset than the static server is allowed to use.
function bundle(root:string) {
  const hash=createHash('sha256')
  const buffer=Buffer.allocUnsafe(65536)
  const queue=['']
  for (const prefix of queue) {
    for (const name of readdirSync(join(root,prefix)).sort()) {
      const path=prefix+name, full=resolve(root,path)
      const stat=lstatSync(full)
      if (stat.isSymbolicLink() || realpathSync(full)!==full) throw Error('Unexpected link in approved build')
      if (stat.isDirectory()) {queue.push(path+'/');continue}
      if (!stat.isFile() || stat.nlink!==1) throw Error('Expected regular Storybook build files')
      const fd=openSync(full,constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
      try {
        const before=fstatSync(fd)
        if (before.dev!==stat.dev || before.ino!==stat.ino || before.nlink!==1) throw Error('Build changed during verification')
        hash.update(JSON.stringify([path,before.size])+'\n')
        let offset=0
        while (offset<before.size) {
          const count=readSync(fd,buffer,0,Math.min(buffer.length,before.size-offset),offset)
          if (!count) throw Error('Incomplete build read')
          hash.update(buffer.subarray(0,count))
          offset+=count
        }
        const after=fstatSync(fd)
        if (after.mtimeMs!==before.mtimeMs || after.size!==before.size) throw Error('Build changed during verification')
      } finally {closeSync(fd)}
    }
  }
  return hash.digest('hex')
}

export async function verifyBuild(root:string,options:BrowserOptions & {build:string},expectedPath?:string) {
  const build=await pathIn(root,options.build,'directory')
  const digest=bundle(build)
  const selected=await inventory(build,options.ids)
  const index=JSON.parse(readFileSync(await pathIn(build,'index.json','file'),'utf8'))
  const entries=selected.map(({id})=>{
    const file=index.entries[id]?.importPath
    const name=index.entries[id]?.exportName
    return {id,exportName:typeof name==='string'?name:undefined,file:typeof file==='string' ? file.replaceAll('\\','/').replace(/^\.\//,'') : ''}
  })
  if (expectedPath && entries.some(entry=>entry.file!==expectedPath))
    throw Error('Index entry does not belong to the generated story. Rebuild the selected package.')
  const result=await inspect(root,options)
  if (bundle(build)!==digest) throw Error('Storybook output changed during browser checks.')
  const plays=result.cases.filter(c=>c.play==='passed').length
  return {digest,stories:selected.length,entries,plays,ok:result.ok && plays===result.cases.length,result}
}
