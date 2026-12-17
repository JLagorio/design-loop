import { closeSync, constants, fstatSync, lstatSync, openSync, opendirSync, readSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { exclusions } from '../discovery/exclusions.js'

// Keep the discovery scanner's exclusions. The two exceptions are Storybook
// configuration and a single known filename in each conventional build directory.
const generated = /^(?:node_modules|bower_components|coverage|build|out|dist|generated|vendor|target|temp|tmp|logs?|venv|cache|__snapshots__|__generated__|playwright-report|test-results|__pycache__)$/i
const sensitive = /(?:credential|password|secret|private|confidential|keyring|vault|certificate|backup|(?:^|[-_.])(?:env|keys?|certs?|data|token|(?:api|access|auth|refresh).?tokens?|id_rsa|dumps?|production|prod|local)(?:$|[-_.]))/i
const MiB = 1024 * 1024
const max = {directories:2048, depth:24, entries:60000, width:4096, files:5000, bytes:32 * MiB}

export function* inputs(root:string, limits:Set<string>, wanted:(file:string, name:string) => boolean) {
  const home = resolve(root)
  try {
    if (!root.trim() || !lstatSync(home).isDirectory()) throw Error()
  } catch { throw Error('Choose a readable product directory') }
  const policy = exclusions(home,limits)
  const queue = [{prefix:'',depth:0}]
  let entries = 0, files = 0, bytes = 0
  directories: for (const {prefix,depth} of queue) {
    const dir = join(home, prefix)
    const build = /(?:^|\/)storybook-static\/$/.test(prefix)
    const names:string[] = []
    try {
      if (!lstatSync(dir).isDirectory()) { limits.add('Profile directory changed'); continue }
      if (build) {
        names.push('index.json')
      } else {
        const handle = opendirSync(dir)
        try {
          for (let row; (row = handle.readSync());) {
            if (row.name === '.design-loop') continue
            if (++entries > max.entries) { limits.add('Profile entry budget reached'); return }
            if (names.length === max.width) { limits.add('Oversized profile directory skipped'); continue directories }
            names.push(row.name)
          }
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
        const stat = lstatSync(path, {throwIfNoEntry:false})
        if (!stat) continue
        if (stat.isSymbolicLink()) { limits.add('Profile links skipped'); continue }
        if (policy.skip(file,stat.isDirectory(),true)) continue
        if (stat.isDirectory()) {
          if (build) continue
          if (depth >= max.depth || queue.length >= max.directories) limits.add('Profile directory budget reached')
          else queue.push({prefix:file + '/',depth:depth + 1})
          continue
        }
        if (!stat.isFile() || !wanted(file,name)) continue
        if (stat.nlink !== 1) { limits.add('Profile links skipped'); continue }
        if (++files > max.files) { limits.add('Profile file budget reached'); return }
        let data:Buffer|undefined
        const cap = /^(?:.*[.-]lockb?(?:\.json|\.yaml)?|npm-shrinkwrap\.json|go\.sum|index\.json)$/i.test(name) ? 8 * MiB : MiB
        if (stat.size > cap) limits.add('Profile file size limit exceeded')
        else if (bytes + stat.size > max.bytes) limits.add('Profile byte budget reached')
        else {
          const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
          try {
            const opened = fstatSync(fd)
            if (!opened.isFile() || opened.nlink !== 1 || opened.size !== stat.size ||
              opened.dev !== stat.dev || opened.ino !== stat.ino) {
              limits.add('Profile input changed during scan')
              continue
            }
            data = Buffer.alloc(stat.size)
            bytes += stat.size
            if (readSync(fd, data, 0, data.length, 0) !== data.length) {
              limits.add('Incomplete profile read')
              data = undefined
            }
          } finally { closeSync(fd) }
        }
        yield {file,name,data}
      } catch { limits.add('Unreadable profile input skipped') }
    }
  }
}
