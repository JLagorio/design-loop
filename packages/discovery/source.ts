// All application parsing happens on text inside one approved root. Never resolve
// application dependencies through Node, import config, or pass parser errors on.
import { closeSync, constants, fstatSync, lstatSync, openSync, opendirSync, readSync, realpathSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { parse, type ParserPlugin } from '@babel/parser'
import type { File, Node } from '@babel/types'
import { example } from './examples.js'
import { exclusions } from './exclusions.js'

const generated = /^(?:node_modules|bower_components|coverage|build|out|dist|generated|vendor|target|temp|tmp|logs?|venv|cache|__snapshots__|__generated__|storybook-static|playwright-report|test-results)$/i
const sensitive = /(?:credential|password|secret|private|confidential|keyring|vault|certificate|backup|(?:^|[-_.])(?:env|keys?|certs?|data|token|(?:api|access|auth|refresh).?tokens?|id_rsa|dumps?|production|prod|local)(?:$|[-_.]))/i
// Classify a candidate path without touching the file system or testing existence.
export const sensitivePath = (path:string) => path.split('/').some(part=>sensitive.test(part))
const supported = /\.(?:[mc]?[jt]sx?|s?css|vue|svelte|html)$/i
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0

const MiB = 1024 * 1024
export type SourceCounts = {
  eligibleFiles:number, eligibleBytes:number, scannedFiles:number, scannedBytes:number,
  skippedFiles:number, skippedBytes:number
}
export type SourceCoverage = SourceCounts & {
  maxFiles:number, maxBytes:number, enumerationComplete:boolean
  batches?:SourceBatch[]
  areas:Array<SourceCounts & {area:string,excludedEntries:number}>
  skippedSamples:Array<{file:string,reason:string}>
  excluded:{ignored:number,nested:number,generated:number,hidden:number,sensitive:number,links:number,unsupported:number}
  exclusionSamples:string[]
}

const workspace = /^(?:apps|packages|clients|libs)\/[^/]+(?=\/)/i
const surfaces = /^(?:features?|modules|domains|routes|pages|views|screens)$/i
const shared = /^(?:ui|ui-kit|primitives|shared|components|design-system|styles|theme)$/i

// A coverage area is a path prefix, not a claim about ownership. Keep route
// groups intact and distinguish flat route files even without a subdirectory.
export function sourceArea(file:string) {
  const parts = file.split('/')
  const stem = parts.pop()!.replace(/(?:\.(?:story|stories|spec|test|module))?\.[^.]+$/i,'')
  const base = workspace.test(file) ? 2 : 0
  const section = parts.findIndex((part,i) => i >= base && surfaces.test(part))
  if (section >= 0) {
    if (section+1 === parts.length && !/^index$/i.test(stem)) parts.push(stem)
    return parts.slice(0,section+2).join('/')
  }
  const ui = parts.indexOf('ui',base)
  if (ui >= 0 && parts[ui+1] && !shared.test(parts[ui+1]))
    return parts.slice(0,ui+2).join('/')
  const app = parts.findIndex((part,i) => i >= base && part === 'app')
  if (app >= 0) {
    let end = app+1
    while (end < parts.length && /^\(.+\)$/.test(parts[end])) end++
    return parts.slice(0,end+1).join('/')
  }
  const src = parts.indexOf('src',base)
  return parts.slice(0,src < 0 ? base+1 : src+2).join('/') || '.'
}

type Candidate = {file:string,area:string,size:number,dev:number,ino:number,rank:number}

function priority(file:string) {
  if (example.test(file)) return /\.(?:stories|story)\./i.test(file) ? 3 : 4
  const parts = file.split('/')
  const name = parts.pop()!
  const ui = parts.some(part=>shared.test(part))
  if (/^(?:app|main|layout|page|router|routes|entry|bootstrap|root|index)\.[mc]?[jt]sx?$/i.test(name) ||
      (ui && /^(?:button|input|select|dialog|checkbox|modal|form|table)\.[mc]?[jt]sx?$/i.test(name))) return 0
  if (/\.(?:[mc]?[jt]sx|s?css|vue|svelte|html)$/i.test(name) ||
      ui || parts.some(part=>/^(?:screens|pages|routes|views)$/i.test(part))) return 1
  return 2
}

function compareFiles(a:Candidate,b:Candidate) {
  return a.rank-b.rank || Math.floor(a.size/65536)-Math.floor(b.size/65536) || compare(a.file,b.file)
}

// One pick from every live group each round. Retire exhausted groups to
// avoid quadratic work when a single feature dwarfs all the others.
function weave(groups:Candidate[][]) {
  let live = groups.sort((a,b)=>compareFiles(a[0],b[0]))
  const result:Candidate[] = []
  for (let i=0; live.length; i++) {
    const next:Candidate[][] = []
    for (const group of live) {
      result.push(group[i])
      if (group.length > i+1) next.push(group)
    }
    live = next
  }
  return result
}

function* schedule(candidates:Candidate[]) {
  // Production sources, then story modules, then fixtures and examples.
  for (const band of [2,3,4]) {
    const apps = new Map<string, Map<string,Candidate[]>>()
    for (const item of candidates) {
      if (Math.max(2,item.rank) !== band) continue
      const app = workspace.exec(item.file)?.[0] ?? '.'
      if (!apps.has(app)) apps.set(app,new Map())
      const areas = apps.get(app)!
      if (!areas.has(item.area)) areas.set(item.area,[])
      areas.get(item.area)!.push(item)
    }
    const groups = [...apps.values()].map(areas=>weave([...areas.values()].map(items=>items.sort(compareFiles))))
    yield* weave(groups)
  }
}

const totals = ():SourceCounts => ({eligibleFiles:0,eligibleBytes:0,scannedFiles:0,scannedBytes:0,skippedFiles:0,skippedBytes:0})

type SourceEntry = Candidate & {batch:number,hash:string}
export type SourceBatch = {index:number,files:number,bytes:number,oversized:boolean}
export type ScanOptions = {
  maxFiles?:number, maxBytes?:number
  onBatch?:(batch:SourceBatch,totalFiles:number)=>void
}
export const defaults = {maxFiles:256,maxBytes:8*MiB}

// Loading the next file must not leave an earlier batch resident. A digest
// verified reread lets aliases, cross-batch links and later analysis passes
// use one consistent source revision without writing raw application code.
function readSource(home:string, canonical:string, item:Candidate) {
  const path = join(home,item.file)
  if (realpathSync(path)!==join(canonical,item.file)) throw Error('Links skipped')
  const fd = openSync(path,constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    const opened = fstatSync(fd)
    if (!opened.isFile() || opened.nlink!==1 || opened.dev!==item.dev || opened.ino!==item.ino || opened.size!==item.size)
      throw Error('Files changed during scan')
    const hash = createHash('sha256')
    const buffer = Buffer.allocUnsafe(Math.min(item.size,256*1024))
    let decoder:TextDecoder|undefined
    let offset = 0, body = ''
    while (offset<item.size) {
      const n = readSync(fd,buffer,0,Math.min(buffer.length,item.size-offset),offset)
      if (!n) throw Error('Incomplete or binary files skipped')
      const bytes = buffer.subarray(0,n)
      hash.update(bytes)
      if (!decoder) {
        // A BOM is positive evidence for UTF-16. Do not guess encodings from
        // arbitrary zero bytes, and retain the original byte hash for drift.
        const bom=n>=2 ? bytes.readUInt16BE(0) : 0
        decoder=new TextDecoder(bom===0xfffe?'utf-16le':bom===0xfeff?'utf-16be':'utf-8',{fatal:true})
      }
      body += decoder.decode(bytes,{stream:true})
      offset += n
    }
    const final = fstatSync(fd)
    if (final.size!==opened.size || final.mtimeMs!==opened.mtimeMs || final.nlink!==1)
      throw Error('Files changed during scan')
    body += decoder?.decode() ?? ''
    if (body.includes('\x00')) {
      // Valid scripts can use an actual NUL inside a quoted separator.
      // Require every NUL to be covered by a literal in a parseable module.
      if (!/\.[mc]?[jt]sx?$/i.test(item.file) || /[\x01-\x08\x0e-\x1f]/.test(body))
        throw Error('Incomplete or binary files skipped')
      try {
        const zeros=new Set<number>()
        for (let i=body.indexOf('\x00');i>=0;i=body.indexOf('\x00',i+1)) zeros.add(i)
        walk(parseSource(item.file,body),node=>{
          if ((node.type==='StringLiteral' || node.type==='TemplateElement' || node.type==='DirectiveLiteral')
            && node.start!=null && node.end!=null) {
            for (let i=node.start;i<node.end;i++) if (body[i]==='\x00') zeros.delete(i)
          }
        })
        if (zeros.size) throw Error()
      } catch { throw Error('Incomplete or binary files skipped') }
    }
    return {text:body,hash:hash.digest('hex')}
  } finally {closeSync(fd)}
}

class BatchSources extends Map<string,string> {
  #entries = new Map<string,SourceEntry>()
  #active = new Map<string,string>()
  #batch = 0
  #home:string
  #canonical:string
  constructor(home:string,canonical:string) {
    super()
    this.#home = home
    this.#canonical = canonical
  }
  #retain(item:SourceEntry, text:string) {
    if (this.#batch!==item.batch) this.#active.clear()
    this.#batch=item.batch
    this.#active.set(item.file,text)
    return text
  }
  append(item:SourceEntry,text:string) {
    // The backing map is only a key index. All public value readers below
    // use the same batched view, including forEach and entries().
    super.set(item.file,'')
    this.#entries.set(item.file,item)
    this.#retain(item,text)
  }
  override get(file:string) {
    const item=this.#entries.get(file)
    if (!item) return
    const cached=this.#active.get(file)
    if (cached!==undefined) return cached
    let current
    try {current=readSource(this.#home,this.#canonical,item)}
    catch {throw Error('Sources changed or became unreadable between batches. Retry on a stable revision.')}
    if (current.hash!==item.hash) throw Error('Sources changed between batches. Retry on a stable revision.')
    return this.#retain(item,current.text)
  }
  override *entries(): MapIterator<[string,string]> {
    for (const file of this.keys()) yield [file,this.get(file)!]
  }
  override [Symbol.iterator]() { return this.entries() }
  override *values(): MapIterator<string> {
    for (const file of this.keys()) yield this.get(file)!
  }
  override forEach(fn:(text:string,file:string,map:Map<string,string>)=>void,that?:unknown) {
    for (const file of this.keys()) fn.call(that,this.get(file)!,file,this)
  }
  override set(_file:string,_text:string):this { throw Error('Read-only source index') }
  override clear():void { throw Error('Read-only source index') }
  override delete(_file:string):boolean { throw Error('Read-only source index') }
  digest(file:string) { return this.#entries.get(file)?.hash }
  get resident() { return {batch:this.#batch,files:this.#active.size} }
}

// Reuse the original byte hash, including any encoding mark. A plain map
// lacks verified metadata and is ineligible for persistent parse reuse.
export function fileDigest(files:Map<string,string>,file:string) {
  return files instanceof BatchSources ? files.digest(file) : undefined
}

export function residentBatch(files:Map<string,string>) {
  return files instanceof BatchSources ? files.resident : undefined
}

export function scan(root:string,opts:ScanOptions={}) {
  const maxFiles=opts.maxFiles ?? defaults.maxFiles, maxBytes=opts.maxBytes ?? defaults.maxBytes
  if (!Number.isSafeInteger(maxFiles) || maxFiles<1) throw Error('maxFiles must be a positive safe integer')
  if (!Number.isSafeInteger(maxBytes) || maxBytes<1) throw Error('maxBytes must be a positive safe integer')
  if (!root || !root.trim()) throw Error('Select a product directory')
  const home = resolve(root)
  try {
    if (!lstatSync(home).isDirectory()) throw Error()
  } catch {
    throw Error('Choose a readable directory rather than a file or link')
  }
  const canonical = realpathSync(home)
  const limits = new Set<string>()
  const policy = exclusions(home,limits)
  const files = new BatchSources(home,canonical)
  const hashes = new Map<string, string>()
  const coverage:SourceCoverage = {...totals(),maxFiles,maxBytes,enumerationComplete:true,areas:[],skippedSamples:[],
    excluded:{ignored:0,nested:0,generated:0,hidden:0,sensitive:0,links:0,unsupported:0},exclusionSamples:[]}
  const candidates:Candidate[] = []
  const counts = new Map<string,SourceCounts>()
  const excluded = new Map<string,number>()
  function incomplete(message:string) {
    coverage.enumerationComplete = false
    limits.add(message)
  }
  function omit(prefix:string,reason?:keyof SourceCoverage['excluded']) {
    if (reason) coverage.excluded[reason]++
    // Never place the excluded name into an area label or a sample.
    const area = sourceArea(prefix + 'index.ts')
    excluded.set(area,(excluded.get(area) ?? 0)+1)
  }

  const queue = ['']
  for (const prefix of queue) {
    const dir = join(home, prefix)
    const names:string[] = []
    try {
      if (!lstatSync(dir).isDirectory() || realpathSync(dir) !== resolve(canonical,prefix)) {
        incomplete('Directory changed during scan')
        continue
      }
      const handle = opendirSync(dir)
      try {
        for (let row; (row = handle.readSync());) {
          if (row.name === '.design-loop') continue
          names.push(row.name)
        }
      } finally { handle.closeSync() }
    } catch {
      if (!prefix) throw Error('Cannot read product directory')
      incomplete('Unreadable directory')
      continue
    }
    for (const name of names.sort(compare)) {
      if (name.startsWith('.')) { omit(prefix,'hidden'); continue }
      if (generated.test(name)) { omit(prefix,'generated'); continue }
      if (/[\\#:\x00-\x1f]/.test(name) || sensitive.test(name)) { omit(prefix,'sensitive'); continue }
      const file = prefix + name
      try {
        const stat = lstatSync(join(home,file))
        if (stat.isSymbolicLink() || (stat.isFile() && stat.nlink !== 1)) {
          omit(prefix,'links')
          limits.add('Links skipped')
          continue
        }
        if (policy.skip(file,stat.isDirectory())) { omit(prefix); continue }
        if (stat.isDirectory()) {
          queue.push(file+'/')
          continue
        }
        if (!stat.isFile() || !supported.test(name)) { omit(prefix,'unsupported'); continue }
        if (/\.(?:min|bundle|generated|d)\./i.test(name)) { omit(prefix,'generated'); continue }
        const area = sourceArea(file)
        if (!counts.has(area)) counts.set(area,totals())
        const scope = counts.get(area)!
        scope.eligibleFiles++
        scope.eligibleBytes += stat.size
        candidates.push({file,area,size:stat.size,dev:stat.dev,ino:stat.ino,rank:priority(file)})
      } catch { incomplete('Unreadable source skipped') }
    }
  }

  const {ignored,nested,samples} = policy.summary()
  Object.assign(coverage.excluded,{ignored,nested})
  coverage.exclusionSamples = samples
  if ([...limits].some(message=>message.includes('.gitignore'))) coverage.enumerationComplete = false
  const batches:SourceBatch[] = []
  coverage.batches=batches
  const included:{file:string,batch:number,bytes:number}[] = []
  const omitted:{file:string,reason:string}[] = []
  let batch:SourceBatch|undefined
  for (const item of schedule(candidates)) {
    const {file,size,area}=item
    const scope=counts.get(area)!
    let source
    try { source=readSource(home,canonical,item) }
    catch(error) {
      const reason=error instanceof Error && ['Files changed during scan','Links skipped','Incomplete or binary files skipped'].includes(error.message)
        ? error.message : 'Unreadable or unrepresentable source skipped'
      limits.add(reason)
      scope.skippedFiles++
      scope.skippedBytes+=size
      omitted.push({file,reason})
      if (coverage.skippedSamples.length<16) coverage.skippedSamples.push({file,reason})
      continue
    }
    if (!batch || batch.files>=maxFiles || batch.bytes+size>maxBytes) {
      if (batch) opts.onBatch?.({...batch},files.size)
      batch={index:batches.length+1,files:0,bytes:0,oversized:size>maxBytes}
      batches.push(batch)
    }
    batch.files++
    batch.bytes+=size
    included.push({file,batch:batch.index,bytes:size})
    files.append({...item,batch:batch.index,hash:source.hash},source.text)
    hashes.set(file,source.hash)
    scope.scannedFiles++
    scope.scannedBytes+=size
  }
  if (batch) opts.onBatch?.({...batch},files.size)
  for (const area of [...counts.keys()].sort(compare)) {
    const scope = counts.get(area)!
    for (const key of Object.keys(scope) as (keyof SourceCounts)[]) coverage[key] += scope[key]
    coverage.areas.push({area,...scope,excludedEntries:excluded.get(area) ?? 0})
  }
  const digest = createHash('sha256')
  for (const file of [...hashes.keys()].sort()) digest.update(JSON.stringify([file,hashes.get(file)])+'\n')
  return {files:files as Map<string,string>, limits:[...limits].sort(), sourceDigest:digest.digest('hex'),coverage,included,omitted}
}

export function parseSource(file: string, source: string): File {
  const plugins: ParserPlugin[] = ['decorators-legacy']
  if (/\.[mc]?tsx?$/i.test(file)) plugins.push('typescript')
  if (!/\.[mc]?ts$/i.test(file)) plugins.push('jsx')
  try {
    return parse(source, {sourceType:'unambiguous', attachComment:false, createImportExpressions:true, plugins})
  } catch { throw Error('Unsupported or incomplete script syntax') }
}

// Iterative preorder traversal works for nested JSX without growing the JS stack.
export function walk(root: Node, callback: (node: Node, parent: Node | null) => void) {
  const stack: [Node, Node | null][] = [[root, null]]
  while (stack.length) {
    const [node, parent] = stack.pop()!
    callback(node, parent)
    const push = (child: unknown) => {
      if (child && typeof child === 'object' && 'type' in child && typeof child.type === 'string')
        stack.push([child as Node, node])
    }
    for (const field of Object.values(node).reverse()) {
      if (Array.isArray(field)) for (let i = field.length - 1; i >= 0; i--) push(field[i])
      else push(field)
    }
  }
}

// A Vite-style entry document can merely host the framework mount. Keep any
// visible body, embedded CSS, or executable inline script marked uninspected.
export function isHtmlShell(file: string, source: string): boolean {
  if (!/\.html$/i.test(file) || /<style\b|\sstyle\s*=/i.test(source)) return false
  const document = source.replace(/<script\b[^>]*>\s*<\/script\s*>/gi, '')
  if (/<script\b/i.test(document)) return false
  const body = /<body\s*>([\s\S]*?)<\/body\s*>/i.exec(document)?.[1]
  if (body === undefined) return false
  const content = body
    .replace(/<!--[^]*?-->/g, '')
    .replace(/<(div|main)\s+id\s*=\s*['"][\w-]+['"]\s*>\s*<\/\1\s*>/gi, '')
  return !content.trim()
}
