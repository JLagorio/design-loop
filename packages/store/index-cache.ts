import { createHash } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import pkg from '../../package.json' with {type:'json'}
import { extract, type FileFacts } from '../discovery/facts.js'
import { readIndexStore } from './index.js'

// Change the revision for any change to file-local extraction, including
// parsing options and example detection. Relinking is deliberately uncached.
const format = ['discovery-1',pkg.devDependencies['@babel/parser'],pkg.devDependencies.postcss].join('/')
const sha = (value:string)=>createHash('sha256').update(value).digest('hex')
const integrity = (key:string,bytes:string,payload:string)=>sha([format,key,bytes,payload].join('\n'))

// Represent every string by an enum index or a span of the verified input.
// Even import specifiers, inline CSS, selection labels and path names stay out
// of the cache. Escaped or synthesized strings may need a fresh parse next time.
const tags = [
  '', '*', 'default', 'script', 'style', 'markup', 'shell',
  'component','story','model','export','route','state',
  'pages-convention','app-convention','jsx-route','route-object'
]
function pack(facts:FileFacts,file:string,source:string) {
  const spans = new Map<string,number[]>()
  return JSON.stringify(facts,(_key,value)=>{
    if (typeof value!=='string') return value
    let span = spans.get(value)
    if (!span) {
      const constant=tags.indexOf(value)
      if (constant>=0) span=[constant]
      else {
        const start=source.indexOf(value)
        if (start>=0) span=[start,value.length]
        else {
          const path=file.indexOf(value)
          if (path<0) throw Error('Cannot reproduce a normalized name from its original input')
          span=[-1-path,value.length]
        }
      }
      spans.set(value,span)
    }
    return {$:span}
  })
}

function unpack(body:string,file:string,source:string):FileFacts {
  // Check the spans before slicing. A cache miss must never skip an analyzer.
  const facts=JSON.parse(body,(_key,value)=>{
    if (typeof value==='string') throw Error('Unexpected literal in discovery index')
    if (!value || typeof value!=='object' || !Object.hasOwn(value,'$')) return value
    const span=value.$
    if (!Array.isArray(span) || !span.every(Number.isSafeInteger)) throw Error('Invalid discovery span')
    const [offset,size]=span
    if (span.length===1 && offset>=0 && offset<tags.length) return tags[offset]
    const buffer=offset<0 ? file : source
    const start=offset<0 ? -1-offset : offset
    if (span.length!==2 || size<=0 || start+size>buffer.length) throw Error('Invalid discovery range')
    return buffer.slice(start,start+size)
  }) as FileFacts
  const line = (n:number)=>Number.isSafeInteger(n) && n>0 && n<=source.length+1
  const str = (v:unknown)=>typeof v==='string'
  const bool = (v:unknown)=>typeof v==='boolean'
  if (facts.type==='script' && /\.[mc]?[jt]sx?$/i.test(file) &&
    bool(facts.dynamic) && bool(facts.dynamicStories) && str(facts.component) &&
    facts.exports.every(pair=>Array.isArray(pair) && pair.length===2 && pair.every(str)) &&
    facts.renders.every(str) &&
    facts.declarations.every(d=>line(d.line) && str(d.name) &&
      ['component','story','model','export','route','state'].includes(d.kind) &&
      (d.origin===undefined || ['pages-convention','app-convention','jsx-route','route-object'].includes(d.origin))) &&
    facts.navigation.every(n=>line(n.line) && str(n.selector) && str(n.value) && str(n.component)) &&
    facts.dependencies.every(d=>line(d.line) && str(d.source) && (d.reexport===undefined || bool(d.reexport)) &&
      d.bindings.every(b=>str(b.local) && str(b.imported)))) return facts
  if (facts.type==='style' && /\.s?css$/i.test(file) && bool(facts.unsupported) &&
    facts.uses.every(str) && facts.tokens.every(t=>line(t.line) && str(t.name)) &&
    facts.imports.every(d=>line(d.line) && str(d.path) && bool(d.url))) return facts
  if (facts.type==='markup' && /\.(?:html|vue|svelte)$/i.test(file) ||
      facts.type==='shell' && /\.html$/i.test(file)) return facts
  throw Error('Invalid discovery record')
}

type Row = {revision:string,bytes:string,payload:string,checksum:string}

export class DiscoveryIndex {
  readonly stats={examined:0,reused:0,parsed:0,removed:0,uncacheable:0,invalid:0}
  #pending = new Map<string,Row>()
  #prior = new Map<string,Row>()
  constructor(db?:DatabaseSync) {
    if (!db || !db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='discovery_index'").get()) return
    for (const row of db.prepare('SELECT key,revision,bytes,payload,checksum FROM discovery_index').iterate()) {
      this.#prior.set(String(row.key),{
        revision:String(row.revision),bytes:String(row.bytes),payload:String(row.payload),checksum:String(row.checksum)
      })
    }
    this.stats.removed=this.#prior.size
  }
  inspect(file:string,source:string,bytes?:string) {
    this.stats.examined++
    const key=sha(file)
    const prior=this.#prior.get(key)
    if (this.#prior.delete(key)) this.stats.removed--
    if (bytes && prior && prior.revision===format && prior.bytes===bytes) {
      try {
        if (integrity(key,bytes,prior.payload)!==prior.checksum) throw Error('Discovery checksum mismatch')
        const facts=unpack(prior.payload,file,source)
        this.stats.reused++
        this.#pending.set(key,prior)
        return facts
      } catch {this.stats.invalid++}
    }
    this.stats.parsed++
    const facts=extract(file,source)
    if (!bytes || facts.type==='unsupported-script' || facts.type==='unsupported-css') {
      this.stats.uncacheable++
    } else {
      try {
        const payload=pack(facts,file,source)
        this.#pending.set(key,{revision:format,bytes,payload,checksum:integrity(key,bytes,payload)})
      } catch {this.stats.uncacheable++}
    }
    return facts
  }

  // Called inside the existing baseline transaction. View conflicts and
  // interrupted publications roll back all insertions, evictions and repairs.
  publish(db:DatabaseSync) {
    if (!db.isTransaction) throw Error('Discovery index publication requires a transaction')
    db.exec(`CREATE TABLE IF NOT EXISTS discovery_index (
      key TEXT PRIMARY KEY NOT NULL, revision TEXT NOT NULL, bytes TEXT NOT NULL,
      payload TEXT NOT NULL, checksum TEXT NOT NULL
    ) WITHOUT ROWID`)
    const stale:string[]=[]
    const changed=new Map(this.#pending)
    for (const row of db.prepare('SELECT key,revision,bytes,payload,checksum FROM discovery_index').iterate()) {
      const key=String(row.key)
      const next=changed.get(key)
      if (!next) stale.push(key)
      else if (next.checksum===row.checksum && next.revision===row.revision &&
        next.bytes===row.bytes && next.payload===row.payload) changed.delete(key)
    }
    const remove=db.prepare('DELETE FROM discovery_index WHERE key=?')
    for (const key of stale) remove.run(key)
    const put=db.prepare('INSERT OR REPLACE INTO discovery_index (key,revision,bytes,payload,checksum) VALUES(?,?,?,?,?)')
    for (const [key,row] of changed) put.run(key,row.revision,row.bytes,row.payload,row.checksum)
  }
}

export async function loadIndex(root:string) {
  return await readIndexStore(root,db=>new DiscoveryIndex(db)) ?? new DiscoveryIndex()
}
