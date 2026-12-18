import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Records } from '../../skills/design-loop/scripts/records.mjs'

const base = '.design-loop/workflows'
export const hash = (data:unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex')
export function ensure(value:unknown, reason:string): asserts value {
  if (!value) throw Error(reason)
}
export const slug = (value:unknown):value is string =>
  typeof value==='string' && /^[a-z][a-z0-9-]{0,47}$/.test(value)
export const message = (error:unknown) =>
  error instanceof Error && !('code' in error) ? error.message : 'Missing or inaccessible workflow file'

export class Journal extends Records {
  constructor(root:string) {
    super(root)
    ensure(root.trim() && lstatSync(resolve(root)).isDirectory(),'Choose the canonical product directory')
  }
  override read(relative:string) {
    ensure(lstatSync(this.path(relative)).nlink===1,'Use separate files without hard links')
    return super.read(relative)
  }
  tasks() {
    if (!this.has(base)) return []
    return readdirSync(this.path(base)).filter(slug).sort()
  }
  entries(task:string) {
    ensure(slug(task),'Invalid task ID')
    const dir = base+'/'+task
    if (!this.has(dir)) return []
    const names = readdirSync(this.path(dir)).filter(n=>!/^\.writing-[A-Za-z0-9]+$/.test(n)).sort()
    let previous = ''
    const ids = new Set<string>()
    return names.map((name,i)=>{
      ensure(name===number(i),'Missing or unrecognized workflow step')
      const raw = this.json(dir+'/'+name+'/event.json')
      const {record,head}=raw
      ensure(record?.previous===previous && record.task===task && record.sequence===i &&
        slug(record.id) && !ids.has(record.id) && head===hash(record),'Damaged or conflicting workflow history')
      ids.add(record.id)
      previous = head
      return {record,head:head as string}
    })
  }
  // A complete, nonempty directory becomes visible at once. Two clients
  // racing to publish the same sequence cannot replace one another's entry.
  append(task:string, sequence:number, value:unknown) {
    ensure(slug(task),'Invalid task ID')
    const folder = base+'/'+task
    for (const dir of ['.design-loop',base,folder]) {
      if (!this.has(dir)) {
        try { mkdirSync(join(this.root,dir),{mode:0o700}) }
        catch(error) { if ((error as NodeJS.ErrnoException).code!=='EEXIST') throw error }
      }
      ensure(lstatSync(this.path(dir)).isDirectory(),'Expected a workflow directory')
    }
    const parent = this.path(folder)
    const temp = mkdtempSync(join(parent,'.writing-'))
    try {
      const body = JSON.stringify(value,null,2)+'\n'
      ensure(Buffer.byteLength(body)<=64*1024*1024,'Workflow record too large for the evidence reader')
      writeFileSync(join(temp,'event.json'),body,{flag:'wx',mode:0o600,flush:true})
      const target=join(parent,number(sequence))
      ensure(!lstatSync(target,{throwIfNoEntry:false}),'Another client advanced the workflow. Resume from its latest head.')
      try { renameSync(temp,target) }
      catch { throw Error('Could not commit workflow step. Refresh task status before retrying.') }
    } finally { rmSync(temp,{recursive:true,force:true}) }
  }
}
const number = (n:number)=>String(n).padStart(10,'0')
