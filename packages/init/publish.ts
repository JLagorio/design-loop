import {linkSync,lstatSync,mkdtempSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {read} from './survey.js'

// A fulfilled report is immutable. A concurrent writer may only win with the same bytes.
export function publish(root:string,path:string,body:string) {
  const parent=join(root,'.design-loop/reports')
  if (!lstatSync(parent).isDirectory()||realpathSync(parent)!==parent) throw Error('Unsafe reports folder')
  const matches=()=>{
    const bytes=read(root,path)
    if (bytes && !bytes.equals(Buffer.from(body))) throw Error('Existing product report differs. Preserve it before retrying.')
    return !!bytes
  }
  if (matches()) return false
  const temp=mkdtempSync(join(parent,'.publish-'))
  try {
    if (realpathSync(temp)!==temp) throw Error('Reports folder changed')
    const file=join(temp,'report')
    writeFileSync(file,body,{flag:'wx',mode:0o600})
    try {linkSync(file,join(root,path))}
    catch (err) {
      if ((err as NodeJS.ErrnoException).code==='EEXIST' && matches()) return false
      throw err
    }
  } finally {rmSync(temp,{force:true,recursive:true})}
  if (!matches()) throw Error('Missing report after publication')
  return true
}
