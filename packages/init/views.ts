import {createHash} from 'node:crypto'
import {linkSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,unlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import type {DatabaseSync} from 'node:sqlite'
import {viewManifest} from '../store/index.js'

const folders = ['intelligence','design-system','storybook','audits','reviews','decisions','knowledge','backlog','reports']
const docs = ['PRODUCT','DESIGN','ARCHITECTURE','DOMAIN','WORKFLOWS','NAVIGATION'].map(n=>n+'.md')
const dataFiles = [
  'intelligence/application-graph.json','intelligence/component-registry.json',
  'intelligence/route-registry.json','intelligence/dependency-map.json',
  'design-system/tokens.json','design-system/components.json','design-system/patterns.json',
  'design-system/inconsistencies.json','storybook/inventory.json','storybook/coverage.json','storybook/gaps.json',
  'audits/coverage.json','audits/baseline.json','audits/profile.json','reports/baseline.html','backlog/findings.json'
]
const names = [...docs,...dataFiles]
const hash = (body:Buffer|string)=>createHash('sha256').update(body).digest('hex')

function checkFolders(root:string,create:boolean) {
  for (const relative of ['',...folders]) {
    const path = join(root,'.design-loop',relative)
    const meta = lstatSync(path,{throwIfNoEntry:false})
    if (!meta && create) mkdirSync(path,{mode:0o700})
    else if (!meta || !meta.isDirectory()) throw Error('Expected a local directory without links at .design-loop/'+relative)
  }
}
function inspect(path:string) {
  const meta = lstatSync(path,{throwIfNoEntry:false})
  if (!meta) return
  if (!meta.isFile() || meta.nlink !== 1 || meta.size > 128*1024*1024) throw Error('Unsafe or oversized project map file')
  return hash(readFileSync(path))
}

export async function checkViews(root:string) {
  const entries = await viewManifest(root)
  if (!entries) return false
  const expected = new Map(entries.map(({path,hash})=>[path,hash]))
  checkFolders(root,false)
  for (const name of names) {
    const digest = inspect(join(root,'.design-loop',name))
    // Existing or edited docs belong to the user. Their change is never damage.
    if (!digest || (!docs.includes(name) && digest!==expected.get(name))) return false
  }
  return true
}

// The SQLite writer lock serializes publication. Preflight all paths first.
// Keep original inodes in a private stage through commit so any write error
// can roll the published paths back without losing an owner's edits.
export function prepareViews(root:string, files:Record<string,string>) {
  if (Object.keys(files).length !== names.length || names.some(n=>!files[n]))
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
    const prior = new Map((await viewManifest(root))?.map(row=>[row.path,row.hash]))
    for (const directory of ['',...folders]) {
      const meta = lstatSync(join(base,directory),{throwIfNoEntry:false})
      if (meta && !meta.isDirectory()) throw Error('Expected a local directory without links at .design-loop/'+directory)
    }
    for (const name of names) validateTarget(name,prior.get(name),inspect(join(base,name)),hash(files[name]))
  }
  function publish(db:DatabaseSync) {
    checkFolders(root,true)
    db.exec('CREATE TABLE IF NOT EXISTS generated_files(path TEXT PRIMARY KEY,hash TEXT NOT NULL)')
    const lookup = db.prepare('SELECT hash FROM generated_files WHERE path=?')
    const record = db.prepare('INSERT OR REPLACE INTO generated_files(path,hash) VALUES(?,?)')
    const release = db.prepare('DELETE FROM generated_files WHERE path=?')
    const changes:{file:string, previous?:string, next:string, name:string}[] = []
    for (const name of names) {
      const file = join(base,name)
      const previous = inspect(file)
      const next = hash(files[name])
      const owner = lookup.get(name)?.hash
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
    if (!changes.length) return
    stage = mkdtempSync(join(base,'cache','.views-'))
    for (const [i,{name}] of changes.entries()) writeFileSync(join(stage,'new-'+i),files[name],{flag:'wx',mode:0o600})
    for (const [i,{file,previous,next,name}] of changes.entries()) {
      if (inspect(file)!==previous) throw Error('A project map file changed during publication. Retry init.')
      if (previous) {
        const old = join(stage,'old-'+i)
        renameSync(file,old)
        undo.push(()=>{linkSync(old,file);unlinkSync(old)})
      }
      const fresh = join(stage,'new-'+i)
      linkSync(fresh,file)
      unlinkSync(fresh)
      undo.push(()=>{if (inspect(file)===next) unlinkSync(file)})
      updated.push(name)
    }
  }
  function finish(ok:boolean) {
    if (!ok) {
      try { for (const rollback of undo.reverse()) rollback() }
      catch { throw Error('Concurrent file edit. Original versions retained under .design-loop/cache/ in the .views- staging directory.') }
    }
    if (stage) rmSync(stage,{recursive:true,force:true})
  }
  return {preflight,publish,finish,preserved,updated,files:names.map(name=>'.design-loop/'+name)}
}
