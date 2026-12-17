import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from 'node:fs'
import { join } from 'node:path'

type Predicate = (part:string) => boolean
type Rule = { directory:boolean, negate:boolean, matches:(parts:string[])=>boolean }
const cap = {fileBytes:64*1024, totalBytes:512*1024, perFile:1024, length:1024}

// Use the same wildcard matcher for characters (*) and complete path segments (**).
// Only the most recent star needs a retry. No pattern can execute code or supply
// an arbitrary regular expression.
function matches(pattern:(Predicate|null)[], input:string|string[], start=0) {
  let token = 0, cursor = start, star = -1, retry = 0
  while (cursor < input.length) {
    const test = pattern[token]
    if (test === null) { star = token++; retry = cursor }
    else if (test && test(input[cursor])) { token++; cursor++ }
    else if (star !== -1) { token = star + 1; cursor = ++retry }
    else return false
  }
  while (pattern[token] === null) token++
  return token === pattern.length
}

function segment(value:string): Predicate {
  if (!/[?*\\[]/.test(value)) return part => part === value
  const pieces:(Predicate|null)[] = []
  for (let i=0; i<value.length; i++) {
    const ch = value[i]
    if (ch === '*') pieces.push(null)
    else if (ch === '?') pieces.push(()=>true)
    else if (ch === '[') {
      const neg = value[i+1] === '!' || value[i+1] === '^'
      if (neg) i++
      const ranges:[string,string][] = []
      while (++i < value.length && (value[i] !== ']' || !ranges.length)) {
        if (value[i] === '[' && value[i+1] === ':') throw Error('Unsupported named class')
        if (value[i] === '\\') i++
        const low = value[i]
        let high = low
        if (value[i+1] === '-' && value[i+2] !== ']') {
          i += 2
          if (value[i] === '\\') i++
          high = value[i]
        }
        ranges.push([low,high])
      }
      if (i >= value.length) throw Error('Invalid character class')
      pieces.push(char=>ranges.some(([lo,hi])=>lo<=char && char<=hi) !== neg)
    } else {
      const literal = ch === '\\' ? value[++i] : ch
      pieces.push(char=>char === literal)
    }
  }
  return part => matches(pieces,part)
}

function parse(line:string, depth:number): Rule | undefined {
  if (line.startsWith('#')) return
  if (line.length > cap.length) throw Error('Pattern too long')
  const negate = line.startsWith('!')
  const value = line.slice(negate ? 1 : 0).replace(/(?<!\\) +$/, '')
  const directory = value.endsWith('/')
  const glob = directory ? value.slice(0,-1) : value
  if (!glob || glob === '/') return
  if (!glob.includes('/')) {
    const name = segment(glob)
    return {negate,directory,matches:parts=>name(parts[parts.length-1])}
  }
  const path = glob.replace(/^\//,'').split('/')
  const pieces = path.map(part=>part === '**' ? null : segment(part))
  // A trailing "/**" includes the contents, but not the directory itself.
  if (path.length > 1 && pieces.at(-1) === null) pieces.push(()=>true)
  return {negate,directory,matches:parts=>matches(pieces,parts,depth)}
}

function readRules(path:string, depth:number, budget:{bytes:number}) {
  const meta = lstatSync(path,{throwIfNoEntry:false})
  if (!meta) return []
  if (!meta.isFile() || meta.nlink !== 1 || meta.size > cap.fileBytes ||
      budget.bytes + meta.size > cap.totalBytes) throw Error('Unusable ignore file')
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    const opened = fstatSync(fd)
    if (!opened.isFile() || opened.nlink !== 1 || opened.dev !== meta.dev ||
        opened.ino !== meta.ino || opened.size !== meta.size) throw Error('Ignore file changed')
    const bytes = Buffer.alloc(meta.size)
    budget.bytes += meta.size
    if (readSync(fd,bytes,0,bytes.length,0) !== meta.size || bytes.includes(0)) throw Error('Invalid ignore file')
    const lines = new TextDecoder('utf-8',{fatal:true}).decode(bytes).split(/\r?\n/)
    const rules:Rule[] = []
    for (const line of lines) {
      const rule = parse(line,depth)
      if (rule) rules.push(rule)
      if (rules.length > cap.perFile) throw Error('Too many patterns')
    }
    return rules
  } finally { closeSync(fd) }
}

// Call while descending from root, after sensitive paths and links have been
// filtered. An excluded parent must be pruned before reading its descendants.
export function exclusions(root:string, limits:Set<string>) {
  const cache = new Map<string, Rule[] | null>()
  const budget = {bytes:0}
  let ignored = 0, nested = 0
  const samples:string[] = []
  function rules(dir:string):Rule[] | null {
    const cached = cache.get(dir)
    if (cached !== undefined) return cached
    const parent = dir ? rules(dir.slice(0,Math.max(0,dir.lastIndexOf('/')))) : []
    let result:Rule[] | null = null
    if (parent) {
      try {
        const local = readRules(join(root,dir,'.gitignore'),dir ? dir.split('/').length : 0,budget)
        result = local.length ? parent.concat(local) : parent
      } catch { limits.add('Unsafe, unreadable or unsupported .gitignore. Affected subtree skipped.') }
    }
    cache.set(dir,result)
    return result
  }
  function skip(relative:string, isDirectory:boolean, rootIndex=false) {
    const dir = relative.slice(0,Math.max(0,relative.lastIndexOf('/')))
    const build = rootIndex && (relative === 'storybook-static' || relative === 'storybook-static/index.json')
    const policies = rules(build ? '' : dir)
    let excluded = !policies
    if (policies && !build && policies.length) {
      const parts = relative.split('/')
      for (let i=policies.length-1; i>=0; i--) {
        const rule = policies[i]
        if ((!rule.directory || isDirectory) && rule.matches(parts)) {
          excluded = !rule.negate
          break
        }
      }
    }
    if (excluded) ignored++
    else if (isDirectory && lstatSync(join(root,relative,'.git'),{throwIfNoEntry:false})) nested++
    else return false
    if (samples.length < 8) samples.push(relative)
    return true
  }
  return {skip,summary:()=>({ignored,nested,samples:[...samples]})}
}
