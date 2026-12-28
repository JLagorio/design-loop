import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const enginePath = fileURLToPath(new URL('./engine.mjs', import.meta.url))

// Large products produce tens of megabytes of JSON. Node's 1 MiB default would
// kill the engine and leave the caller with nothing.
const MAX_OUTPUT = 512 * 1024 * 1024

function engineMessage(stderr) {
  for (const line of String(stderr || '').split('\n')) {
    try {
      const { error } = JSON.parse(line)
      if (typeof error === 'string' && error) return error
    } catch {
      // Node warnings share stderr with the engine's one-line JSON error.
    }
  }
  return ''
}

// Resolves to { value } or { error }, never both, so a check that could not run
// can't be mistaken for one that found nothing.
export function engineJson(args, { timeout = 120000 } = {}) {
  return new Promise(done => {
    execFile(
      process.execPath,
      [enginePath, ...args, '--json'],
      { encoding: 'utf8', timeout, maxBuffer: MAX_OUTPUT },
      (err, stdout, stderr) => {
        if (err) {
          if (err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return done({ error: 'output was too large to read' })
          if (err.killed) return done({ error: `timed out after ${timeout / 1000}s` })
          return done({ error: engineMessage(stderr) || `engine stopped (${err.signal || `exit ${err.code}`})` })
        }
        try {
          done({ value: JSON.parse(stdout) })
        } catch {
          done({ error: 'engine returned unreadable output' })
        }
      }
    )
  })
}
