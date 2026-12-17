import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import { sensitivePath } from './source.js'
import { inputs } from '../profile/files.js'

type ObjectData = Record<string,unknown>
type Mappings = {base:string, rules:Record<string,string[]>}
type Options = {baseUrl?:string|null, paths?:Mappings}
type Package = {dir:string, data:ObjectData}
type Routing = 'desktop'|'file-based'|'unknown'
export interface Resolution {
  digest:string
  configs:string[]
  packages:string[]
  aliases:number
  baseUrl:number
  workspace:number
  unresolved:number
  excluded:number
  excludedConsumers:{file:string,line:number}[]
  targets:Record<string,string>
  routing?:Record<string,Routing>
}

export const extensions = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.css', '.scss', '.vue', '.svelte']
const marker = (name:string)=>name==='tauri.conf.json' || /^(?:next|nuxt)\.config\.[cm]?[jt]s$/.test(name)
const wanted = (file:string,name:string) => !file.split('/').some(part=>part.startsWith('.')) &&
  (name==='package.json' || marker(name) || /^(?:ts|js)config(?:\.[^/]+)?\.json$/i.test(name))
const object = (value:unknown):value is ObjectData => !!value && typeof value==='object' && !Array.isArray(value)
const key = (file:string, source:string) => createHash('sha256').update(JSON.stringify([file,source])).digest('hex')

// Only request metadata through the project's existing exclusions. Never follow
// a filename or "extends" target on disk. Both resolver lookups are map-only.
function metadata(root:string, limits:Set<string>, accept?:(file:string,name:string,body:string)=>void) {
  const hash = createHash('sha256')
  const skipped = new Set<string>()
  for (const {file,name,data,digest} of inputs(root,skipped,wanted,(_,name)=>!marker(name))) {
    hash.update(JSON.stringify([file,digest])+'\n')
    if (marker(name)) accept?.(file,name,'')
    else if (data) accept?.(file,name,data.toString('utf8'))
    else limits.add('Unavailable resolution metadata')
  }
  if (skipped.size) limits.add('Some resolution paths could not be inspected')
  return hash.update(JSON.stringify([...skipped].sort())).digest('hex')
}
export const resolutionDigest = (root:string) => metadata(root,new Set())

// Resolve a convention within its own package. A desktop shell can also ship a
// Next.js frontend, and a sibling web workspace can have different routing.
export function allowsFileRoutes(file:string,resolution?:Resolution) {
  const routing = resolution?.routing
  if (!routing) return true
  for (let dir=posix.dirname(file);;dir=posix.dirname(dir)) {
    if (Object.hasOwn(routing,dir)) return routing[dir]!=='desktop'
    if (dir==='.' || dir==='/') return true
  }
}

function parseConfig(body:string) {
  // Preserve string literals while removing JSONC comments and trailing commas.
  const stripped = body.replace(/^\uFEFF/,'')
    .replace(/"(?:[^"\\]|\\.)*"|\/\/[^\r\n]*|\/\*[^]*?\*\//g, token=>token.startsWith('/') ? ' ' : token)
    .replace(/"(?:[^"\\]|\\.)*"|,(?=\s*[}\]])/g, token=>token===',' ? '' : token)
  return JSON.parse(stripped) as unknown
}

const relative = (specifier:string)=>/^\.\.?(?:\/|$)/.test(specifier)
function under(dir:string,path:string) {
  if (path.startsWith('/') || /[\x00-\x1f:\\]/.test(path)) return
  const file = posix.join(dir,path)
  if (file!=='..' && !file.startsWith('../')) return file
}

function lookup(files:Map<string,string>,path:string|undefined) {
  if (!path) return
  if (files.has(path)) return path
  if (/\.[mc]?jsx?$/.test(path)) {
    const ts = path.replace(/j(sx?)$/, 't$1')
    for (const variant of [ts, ts + 'x']) if (files.has(variant)) return variant
  }
  for (const base of [path,posix.join(path,'index')])
    for (const ext of extensions) if (files.has(base+ext)) return base+ext
}

// Resolver consumers can replay a graph link without reading the source or
// persisting arbitrary package specifiers or configuration values in the graph.
export function resolveFile(files:Map<string,string>, file:string, specifier:string, resolution?:Resolution) {
  if (relative(specifier)) return lookup(files,under(posix.dirname(file),specifier.split(/[?#]/,1)[0]))
  if (resolution) {
    const target = resolution.targets[key(file,specifier)]
    if (target && files.has(target)) return target
  }
}

function match(rules:ObjectData, source:string) {
  if (Object.hasOwn(rules,source)) return {pattern:source,substitution:''}
  let best = -1
  let result:{pattern:string,substitution:string}|undefined
  for (const pattern of Object.keys(rules)) {
    const star = pattern.indexOf('*')
    if (star<=best || pattern.indexOf('*',star+1)!==-1 || source.length<pattern.length-1) continue
    const suffix = pattern.slice(star+1)
    if (source.startsWith(pattern.slice(0,star)) && source.endsWith(suffix)) {
      best = star
      result = {pattern,substitution:source.slice(star,source.length-suffix.length)}
    }
  }
  return result
}

function* entryTargets(input:unknown):Generator<string> {
  const stack = [input]
  while (stack.length) {
    const item = stack.pop()
    if (typeof item==='string') yield item
    else if (Array.isArray(item)) {
      for (let i=item.length-1;i>=0;i--) stack.push(item[i])
    } else if (object(item)) {
      for (const condition of ['require','node','default','browser','import','source'])
        if (Object.hasOwn(item,condition)) stack.push(item[condition])
    }
  }
}

function packageTarget(candidate:(path:string|undefined)=>string|undefined, pkg:Package, rest:string) {
  const {data,dir} = pkg
  let entries:unknown = rest ? [rest,'src/'+rest] : [data.source,data.module,data.main,'index','src/index']
  let capture = ''
  if (Object.hasOwn(data,'exports')) {
    const map = data.exports
    if (object(map) && Object.keys(map).some(name=>name.startsWith('.'))) {
      const selected = match(map,rest?'./'+rest:'.')
      if (!selected) return
      entries = map[selected.pattern]
      capture = selected.substitution
    } else {
      if (rest) return
      entries = map
    }
  }
  for (const raw of entryTargets(entries)) {
    const name = raw.replace('*',()=>capture)
    const path = under('.',name)
    if (!path) continue
    const target = candidate(under(dir,path))
    if (target) return target
    // Workspace manifests often point at ignored build output. A same-stem
    // source is a useful static candidate, never runtime package verification.
    if (/^(?:dist|build|lib|out)\//.test(path)) {
      const source = candidate(under(dir,path.replace(/^[^/]+\//,'src/')))
      if (source) return source
    }
  }
}

export function resolver(root:string, files:Map<string,string>, limits:Set<string>) {
  const configs = new Map<string,ObjectData>()
  const packages = new Map<string,Package|null>()
  const manifests:string[] = []
  const dependencies = new Map<string,Set<string>>()
  const routing:Record<string,Routing> = Object.create(null)
  function mark(dir:string,kind:Routing) {
    if (kind==='file-based' || (kind==='desktop' && routing[dir]!=='file-based')) routing[dir]=kind
    else routing[dir] ??= kind
  }
  const digest = metadata(root,limits,(file,name,body)=>{
    const dir = posix.dirname(file)
    if (name==='tauri.conf.json') return mark(posix.basename(dir)==='src-tauri' ? posix.dirname(dir) : dir,'desktop')
    if (marker(name)) return mark(dir,'file-based')
    try {
      const data:unknown = name==='package.json' ? JSON.parse(body) : parseConfig(body)
      if (!object(data)) throw Error()
      if (name!=='package.json') { configs.set(file,data); return }
      mark(dir,'unknown')
      const declared=new Set<string>()
      dependencies.set(dir,declared)
      for (const field of [data.dependencies,data.devDependencies,data.peerDependencies,data.optionalDependencies]) {
        if (!object(field)) continue
        for (const dep of Object.keys(field)) {
          declared.add(dep)
          if (['next','nuxt','@sveltejs/kit'].includes(dep)) mark(dir,'file-based')
          if (dep==='electron' || dep.startsWith('@tauri-apps/')) mark(dir,'desktop')
        }
      }
      if (typeof data.name==='string' && data.name) {
        manifests.push(file)
        packages.set(data.name,packages.has(data.name) ? null : {dir:posix.dirname(file),data})
      }
    } catch { limits.add('Invalid resolution metadata skipped') }
  })
  const resolution:Resolution = {digest,configs:[...configs.keys()].sort(),packages:manifests.sort(),routing,
    aliases:0,baseUrl:0,workspace:0,unresolved:0,excluded:0,excludedConsumers:[],targets:Object.create(null)}
  const options = new Map<string,Options>()
  const parents = new Set<string>()
  function readOptions(file:string):Options {
    const existing = options.get(file)
    if (existing) return existing
    if (parents.has(file)) { limits.add('Cyclic compiler config inheritance'); return {} }
    parents.add(file)
    const data = configs.get(file)!
    const dir = posix.dirname(file)
    const result:Options = {}
    for (const ref of Array.isArray(data.extends) ? data.extends : [data.extends]) {
      if (typeof ref!=='string') continue
      const path = relative(ref) && under(dir,ref)
      const target = path && [path,path+'.json',posix.join(path,'tsconfig.json')].find(file=>configs.has(file))
      if (target) Object.assign(result,readOptions(target))
      else limits.add('External or unavailable compiler config inheritance skipped')
    }
    const compiler = data.compilerOptions
    if (object(compiler)) {
      if (typeof compiler.baseUrl==='string') {
        result.baseUrl = under(dir,compiler.baseUrl) ?? null
        if (!result.baseUrl) limits.add('Compiler baseUrl outside selected root skipped')
      }
      if (object(compiler.paths)) {
        const rules:Record<string,string[]> = Object.create(null)
        for (const [pattern,targets] of Object.entries(compiler.paths)) {
          if (Array.isArray(targets)) rules[pattern] = targets.filter(v=>typeof v==='string')
        }
        // An invalid base cannot implicitly turn into the config's directory.
        result.paths = result.baseUrl===null ? undefined : {base:result.baseUrl ?? dir,rules}
      }
    }
    parents.delete(file)
    options.set(file,result)
    return result
  }
  const directories = new Map<string,Options>()
  function settings(dir:string):Options {
    if (directories.has(dir)) return directories.get(dir)!
    let active:Options|undefined
    for (const name of ['tsconfig.json','jsconfig.json','tsconfig.app.json']) {
      const path = posix.join(dir,name)
      if (!configs.has(path)) continue
      active = readOptions(path)
      if (active.paths || active.baseUrl) break
    }
    const result = active ?? (dir==='.' ? {} : settings(posix.dirname(dir)))
    directories.set(dir,result)
    return result
  }
  function link(file:string,specifier:string,line:number) {
    // A candidate can match the privacy filter even when no such file exists.
    // Resolve all fallbacks before attributing a gap, never probing the disk.
    let restricted = false
    function candidate(path:string|undefined) {
      const target = lookup(files,path)
      if (!target && path && sensitivePath(path)) restricted = true
      return target
    }
    function excluded() {
      resolution.excluded++
      resolution.excludedConsumers.push({file,line})
      limits.add('Some local dependencies not resolved because candidate paths match source privacy rules. File existence is unknown.')
      return null
    }
    if (relative(specifier)) {
      const target = candidate(under(posix.dirname(file),specifier.split(/[?#]/,1)[0]))
      return restricted ? excluded() : target
    }
    if (!specifier || /[\x00-\x1f:\\]/.test(specifier)) return
    const source = specifier[0]+specifier.slice(1).split(/[?#]/,1)[0]
    const {baseUrl,paths} = settings(posix.dirname(file))
    const selected = paths && match(paths.rules,source)
    function record(target:string, via:'aliases'|'baseUrl'|'workspace') {
      resolution.targets[key(file,specifier)] = target
      resolution[via]++
      return target
    }
    if (paths && selected) for (const pattern of paths.rules[selected.pattern]) {
      const target = candidate(under(paths.base,pattern.replace('*',()=>selected.substitution)))
      if (target) return record(target,'aliases')
    }
    if (baseUrl) {
      const target = candidate(under(baseUrl,source))
      if (target) return record(target,'baseUrl')
    }
    const name = source.split('/').slice(0,source.startsWith('@') ? 2 : 1).join('/')
    const pkg = packages.get(name)
    if (pkg) {
      const target = packageTarget(candidate,pkg,source.slice(name.length+1))
      if (target) return record(target,'workspace')
    }
    if (pkg!==undefined || selected && selected.pattern!=='*' || /^(?:[@~#]\/|\/)/.test(source)) {
      if (restricted || sensitivePath(source)) return excluded()
      resolution.unresolved++
      limits.add(pkg===null ? 'Ambiguous local package name' : 'Some local imports or path aliases could not be resolved')
    }
  }
  // CSS bare URLs are relative. Only infer a package import for a quoted
  // specifier declared by the nearest manifest, after checking local styles.
  function styleImport(file:string,path:string) {
    if (path.startsWith('/')) return path
    const local = './'+path
    if (relative(path) || resolveFile(files,file,local)) return local
    const name=path.split('/').slice(0,path.startsWith('@')?2:1).join('/')
    for (let dir=posix.dirname(file);;dir=posix.dirname(dir)) {
      const declared=dependencies.get(dir)
      if (declared) return declared.has(name) ? path : local
      if (dir==='.') return local
    }
  }
  return {resolution,link,styleImport}
}
