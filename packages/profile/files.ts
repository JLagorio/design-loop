import { constants as buffers } from 'node:buffer'
import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, lstatSync, openSync, opendirSync, readSync, realpathSync, type Stats } from 'node:fs'
import { join, resolve } from 'node:path'
import { exclusions } from '../discovery/exclusions.js'

// Keep the discovery scanner's exclusions. The two exceptions are Storybook
// configuration and a single known filename in each conventional build directory.
const generated = /^(?:node_modules|bower_components|coverage|build|out|dist|generated|vendor|target|temp|tmp|logs?|venv|cache|__snapshots__|__generated__|playwright-report|test-results|__pycache__)$/i
const sensitive = /(?:credential|password|secret|private|confidential|keyring|vault|certificate|backup|(?:^|[-_.])(?:env|keys?|certs?|data|token|(?:api|access|auth|refresh).?tokens?|id_rsa|dumps?|production|prod|local)(?:$|[-_.]))/i
type Select = (file:string, name:string) => boolean

function sameFile(a:Stats,b:Stats) {
  return b.isFile() && b.nlink === 1 && a.dev === b.dev && a.ino === b.ino &&
    a.size === b.size && a.mtimeMs === b.mtimeMs && a.ctimeMs === b.ctimeMs
}

// Read only the files selected by this pass. Hash-only inputs share one buffer
// regardless of total bytes. Parsers can request the current JSON file as well.
function readInput(path:string, stat:Stats, scratch:Buffer, retain:boolean, limits:Set<string>) {
  const fd = openSync(path,constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    if (!sameFile(stat,fstatSync(fd))) {
      limits.add('Profile input changed during scan')
      return
    }
    const hash = createHash('sha256')
    // JSON.parse requires a string. Still hash every byte if Node cannot
    // represent this input as a single UTF-8 string.
    const data = retain && stat.size <= buffers.MAX_STRING_LENGTH ? Buffer.allocUnsafe(stat.size) : undefined
    if (retain && !data) limits.add('Metadata fingerprinted only. JSON exceeds the runtime text size limit.')
    let offset = 0
    while (offset < stat.size) {
      const size = Math.min(scratch.length,stat.size-offset)
      const chunk = data ? data.subarray(offset,offset+size) : scratch
      const n = readSync(fd,chunk,0,size,offset)
      if (!n) {
        limits.add('Incomplete profile read')
        return
      }
      hash.update(chunk.subarray(0,n))
      offset += n
    }
    if (!sameFile(stat,fstatSync(fd)) || !sameFile(stat,lstatSync(path))) {
      limits.add('Profile input changed during scan')
      return
    }
    return {digest:hash.digest('hex'),data}
  } finally { closeSync(fd) }
}

export function* inputs(root:string, limits:Set<string>, wanted:Select, retain:Select=()=>false) {
  const home = resolve(root)
  try {
    if (!root.trim() || !lstatSync(home).isDirectory()) throw Error()
  } catch { throw Error('Choose a readable product directory') }
  const canonical = realpathSync(home)
  const policy = exclusions(home,limits)
  const scratch = Buffer.allocUnsafe(64*1024)
  // Preserve deterministic breadth-first hashing without keeping paths for
  // already processed directories or imposing a width/depth/file budget.
  let current = ['']
  while (current.length) {
    const next:string[] = []
    for (const prefix of current) {
      const dir = join(home,prefix)
      const build = /(?:^|\/)storybook-static\/$/.test(prefix)
      const names:string[] = []
      try {
        if (!lstatSync(dir).isDirectory() || realpathSync(dir) !== resolve(canonical,prefix)) {
          limits.add('Profile directory changed')
          continue
        }
        if (build) {
          names.push('index.json')
        } else {
          const handle = opendirSync(dir)
          try {
            for (let row; (row = handle.readSync());)
              if (row.name !== '.design-loop') names.push(row.name)
          } finally { handle.closeSync() }
        }
      } catch {
        if (!prefix) throw Error('Cannot read product directory')
        limits.add('Unreadable profile directory')
        continue
      }
      for (const name of names.sort()) {
        if ((name.startsWith('.') && name !== '.storybook') || /[\\#:\x00-\x1f]/.test(name)
          || generated.test(name) || sensitive.test(name)) continue
        const file = prefix + name
        const path = join(home,file)
        try {
          const stat = lstatSync(path,{throwIfNoEntry:false})
          if (!stat) {
            if (!build) limits.add('Profile input changed during scan')
            continue
          }
          if (stat.isSymbolicLink()) { limits.add('Profile links skipped'); continue }
          if (policy.skip(file,stat.isDirectory(),true)) continue
          if (stat.isDirectory()) {
            if (!build) next.push(file + '/')
            continue
          }
          if (!stat.isFile() || !wanted(file,name)) continue
          if (stat.nlink !== 1 || realpathSync(path) !== join(canonical,file)) {
            limits.add('Profile links skipped')
            continue
          }
          const input = readInput(path,stat,scratch,retain(file,name),limits)
          if (input) yield {file,name,...input}
        } catch { limits.add('Unreadable profile input skipped') }
      }
    }
    current = next
  }
}
