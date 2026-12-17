import {createHash} from 'node:crypto'
import {closeSync,constants,fstatSync,linkSync,lstatSync,mkdirSync,mkdtempSync,openSync,readSync,
  renameSync,rmSync,unlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import type {DatabaseSync} from 'node:sqlite'
import {viewManifest} from '../store/index.js'

const folders = ['cache','intelligence','design-system','storybook','audits','reviews','decisions','knowledge',
  'learning','backlog','reports','reports/current','areas']
const docs = ['PRODUCT','DESIGN','ARCHITECTURE','DOMAIN','WORKFLOWS','NAVIGATION'].map(n=>n+'.md')
const required = [...docs,...docs.map(name=>'reports/current/'+name),
  'intelligence/application-graph.json','intelligence/component-registry.json',
  'intelligence/route-registry.json','intelligence/dependency-map.json','intelligence/workflow-traces.json',
  'design-system/tokens.json','design-system/components.json','design-system/patterns.json',
  'design-system/catalog.json','design-system/inconsistencies.json','storybook/plan.json','storybook/inventory.json','storybook/coverage.json','storybook/gaps.json',
  'audits/coverage.json','audits/baseline.json','audits/profile.json','reports/baseline.html',
  'learning/recommendations.json','backlog/findings.json','backlog/recurrence.json'
]
const area = /^areas\/(?!.*--)[a-z0-9][a-z0-9-]{0,51}-[a-f0-9]{12}\.md$/
const hash = (body:string)=>createHash('sha256').update(body).digest('hex')

// Never resolve arbitrary paths from a previous checkout's SQLite manifest.
function manifest(entries:{path:unknown,hash:unknown}[]) {
  const result = new Map<string,string>()
  for (const {path,hash} of entries) {
    if (typeof path!=='string' || result.has(path) || (!required.includes(path) && !area.test(path)) ||
      typeof hash!=='string' || !/^[a-f0-9]{64}$/.test(hash)) throw Error('Unrecognized product map record')
    result.set(path,hash)
  }
  return result
}

function checkFolders(root:string,mode:'preflight'|'create'|'verify') {
  for (const relative of ['',...folders]) {
    const path = join(root,'.design-loop',relative)
    const meta = lstatSync(path,{throwIfNoEntry:false})
    if (!meta && mode==='create') mkdirSync(path,{mode:0o700})
    else if (!meta && mode==='preflight') continue
    else if (!meta || !meta.isDirectory()) throw Error('Expected a local directory without links at .design-loop/'+relative)
  }
}

export function inspect(path:string,consume?:(chunk:Buffer)=>void) {
  const meta = lstatSync(path,{throwIfNoEntry:false})
  if (!meta) return
  if (!meta.isFile() || meta.nlink !== 1) throw Error('Unsafe project map file')
  const fd = openSync(path,constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    const check = (current = fstatSync(fd)) => {
      if (!current.isFile() || current.nlink!==1 || current.dev!==meta.dev || current.ino!==meta.ino ||
        current.size!==meta.size || current.mtimeMs!==meta.mtimeMs || current.ctimeMs!==meta.ctimeMs)
        throw Error('Project map file changed during verification')
    }
    check()
    const digest = createHash('sha256')
    const chunk = Buffer.allocUnsafe(Math.min(64*1024,meta.size))
    let offset = 0
    while (offset < meta.size) {
      const n = readSync(fd,chunk,0,Math.min(chunk.length,meta.size-offset),offset)
      if (!n) throw Error('Incomplete project map file read')
      digest.update(chunk.subarray(0,n))
      consume?.(chunk.subarray(0,n))
      offset += n
    }
    check()
    check(lstatSync(path))
    return digest.digest('hex')
  } finally { closeSync(fd) }
}

export async function checkViews(root:string) {
  const entries = await viewManifest(root)
  if (!entries) return false
  const expected = manifest(entries)
  checkFolders(root,'verify')
  for (const name of new Set([...required,...expected.keys()])) {
    const digest = inspect(join(root,'.design-loop',name))
    // Root notes can be human-owned. All current generated views stay checked.
    if (!digest || (!docs.includes(name) && digest!==expected.get(name))) return false
  }
  return true
}

// The SQLite writer lock serializes publication. Preflight all paths first.
// Keep original inodes in a private stage through commit so any write error
// can roll the published paths back without losing an owner's edits.
export function prepareViews(root:string, files:Record<string,string>) {
  const names = [...required,...Object.keys(files).filter(name=>area.test(name)).sort()]
  if (Object.keys(files).length !== names.length ||
    names.some(n=>!Object.hasOwn(files,n) || typeof files[n]!=='string' || !files[n]))
    throw Error('The generated product map is incomplete.')
  const base = join(root,'.design-loop')
  const preserved:string[] = [], updated:string[] = []
  let stage = ''
  const undo:(()=>void)[] = []
  function validateTarget(name:string, owner:unknown, previous:string|undefined, next:string) {
    if (previous && previous!==next && previous!==owner && !docs.includes(name))
      throw Error('Existing baseline differs at .design-loop/'+name+'. Preserve or move this file before retrying.')
  }
  async function preflight() {
    // Reject user edits and redirects before any graph history advances.
    const prior = manifest(await viewManifest(root) ?? [])
    checkFolders(root,'preflight')
    for (const name of names) validateTarget(name,prior.get(name),inspect(join(base,name)),hash(files[name]))
    for (const name of prior.keys()) {
      if (area.test(name) && !Object.hasOwn(files,name)) inspect(join(base,name))
    }
  }
  function publish(db:DatabaseSync) {
    checkFolders(root,'create')
    db.exec('CREATE TABLE IF NOT EXISTS generated_files(path TEXT PRIMARY KEY,hash TEXT NOT NULL)')
    const owners = manifest(db.prepare('SELECT path,hash FROM generated_files').all().map(row=>({path:row.path,hash:row.hash})))
    const record = db.prepare('INSERT OR REPLACE INTO generated_files(path,hash) VALUES(?,?)')
    const release = db.prepare('DELETE FROM generated_files WHERE path=?')
    const changes:{file:string, previous?:string, next?:string, name:string}[] = []
    for (const name of names) {
      const file = join(base,name)
      const previous = inspect(file)
      const next = hash(files[name])
      const owner = owners.get(name)
      if (previous && previous !== owner) {
        if (docs.includes(name)) {
          preserved.push(name)
          if (owner) release.run(name)
          continue
        }
        validateTarget(name,owner,previous,next)
      }
      if (owner!==next) record.run(name,next)
      if (previous!==next) changes.push({file,previous,next,name})
    }
    // A removed area leaves the active manifest. Retire only a byte-identical
    // generated page. Preserve user annotations and any unrelated files.
    for (const [name,owner] of owners) {
      if (!area.test(name) || Object.hasOwn(files,name)) continue
      const file = join(base,name)
      const previous = inspect(file)
      if (previous===owner) changes.push({file,previous,name})
      else if (previous) preserved.push(name)
      release.run(name)
    }
    if (!changes.length) return
    stage = mkdtempSync(join(base,'cache','.views-'))
    for (const [i,{name,next}] of changes.entries()) {
      if (next) writeFileSync(join(stage,'new-'+i),files[name],{flag:'wx',mode:0o600})
    }
    for (const [i,{file,previous,next,name}] of changes.entries()) {
      if (inspect(file)!==previous) throw Error('A project map file changed during publication. Retry init.')
      if (previous) {
        const old = join(stage,'old-'+i)
        renameSync(file,old)
        undo.push(()=>{linkSync(old,file);unlinkSync(old)})
      }
      if (next) {
        const fresh = join(stage,'new-'+i)
        linkSync(fresh,file)
        unlinkSync(fresh)
        undo.push(()=>{if (inspect(file)===next) unlinkSync(file)})
      }
      updated.push(name)
    }
  }
  function finish(ok:boolean) {
    if (!ok) {
      let failed = false
      for (const rollback of undo.reverse()) {
        try { rollback() } catch { failed = true }
      }
      if (failed) throw Error('Concurrent file edit. Original versions retained under .design-loop/cache/ in the .views- staging directory.')
    }
    if (stage) rmSync(stage,{recursive:true,force:true})
  }
  return {preflight,publish,finish,preserved,updated,files:names.map(name=>'.design-loop/'+name)}
}

// Stricter than status: a changed root note must take the normal publication
// path, which relinquishes ownership even when the source itself is unchanged.
// Only capture bytes from fixed view names while hashing that same descriptor.
export function replayViews(root:string,db:DatabaseSync,capture:ReadonlySet<string>) {
  checkFolders(root,'verify')
  const owners=manifest(db.prepare('SELECT path,hash FROM generated_files').all().map(row=>({path:row.path,hash:row.hash})))
  const names=[...required,...[...owners.keys()].filter(k=>area.test(k)).sort()]
  const preserved:string[]=[], bodies=new Map<string,Buffer>(), signature=createHash('sha256')
  for (const name of names) {
    const owner=owners.get(name)
    const chunks:Buffer[]|undefined=capture.has(name)?[]:undefined
    const digest=inspect(join(root,'.design-loop',name),chunks ? bytes=>chunks.push(Buffer.from(bytes)) : undefined)
    if (!digest || (owner ? owner!==digest : !docs.includes(name))) throw Error('Missing or modified current view')
    if (!owner) preserved.push(name)
    if (chunks) bodies.set(name,Buffer.concat(chunks))
    signature.update(JSON.stringify([name,owner,digest])+'\n')
  }
  return {files:names.map(name=>'.design-loop/'+name),preserved,bodies,owners,signature:signature.digest('hex')}
}
