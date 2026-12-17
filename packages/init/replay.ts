import {createHash} from 'node:crypto'
import {lstatSync,readdirSync,realpathSync} from 'node:fs'
import {join,resolve} from 'node:path'
import type {DatabaseSync} from 'node:sqlite'
import pkg from '../../package.json' with {type:'json'}
import type {Snapshot} from '../core/index.js'
import type {scan} from '../discovery/source.js'
import {recommendations} from '../learning/reconciliation.js'
import {validateIndex} from '../store/index-cache.js'
import {readIndexStore} from '../store/index.js'
import {render} from '../store/report.js'
import type {Delta} from './delta.js'
import {areaNotePath} from './notes.js'
import {readBundle,visible} from './persistence.js'
import type {RecurrenceHistory} from './recurrence.js'
import type {Baseline,Finding} from './types.js'
import {inspect,replayViews} from './views.js'

const format='whole-baseline-1'
const hash=(value:string)=>createHash('sha256').update(value).digest('hex')
const hex=(value:unknown):value is string=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value)
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)
const capture=new Set(['audits/baseline.json','audits/coverage.json','backlog/findings.json'])
type Sources=ReturnType<typeof scan>

// Hash only project-local authoring inputs, never traverse an unknown directory
// from a DB row. Linked evidence outside these folders is checked by recomputing
// recommendations. An unsafe input disables the shortcut, not the normal audit.
function authoring(root:string) {
  const base=resolve(root,'.design-loop')
  if (realpathSync(base)!==base) throw Error('Unsupported record root')
  const fingerprint=createHash('sha256')
  const dirs=['reviews','dispatch','features','experiments','knowledge','lessons','learning','decisions','retired']
  for (const name of ['.gitignore','cache/.gitignore','config.toml']) {
    const digest=inspect(join(base,name))
    if (!digest && name!=='config.toml') throw Error('Missing local cache settings')
    fingerprint.update(JSON.stringify([name,digest]))
  }
  for (const dir of dirs) {
    const path=join(base,dir)
    const stat=lstatSync(path,{throwIfNoEntry:false})
    if (!stat) continue
    if (!stat.isDirectory() || realpathSync(path)!==path) throw Error('Invalid records directory')
    fingerprint.update(JSON.stringify([dir]))
    for (const name of readdirSync(path).sort()) {
      const file=join(path,name), relative=dir+'/'+name
      const meta=lstatSync(file)
      if (meta.isDirectory()) dirs.push(relative)
      else {
        const digest=inspect(file)
        if (!digest) throw Error('Record changed during replay')
        fingerprint.update(JSON.stringify([relative,digest]))
      }
    }
  }
  return fingerprint.digest('hex')
}

// A receipt binds exactly the active graph, rather than every historical graph.
// Check the existing rows against the cold analyzer before issuing a receipt.
// Keep the stored state small: neither the source nor the result is duplicated.
function graphProof(db:DatabaseSync,run:number,snapshot?:Snapshot) {
  const result=createHash('sha256')
  const row=db.prepare('SELECT id,recorded,engine,digest,counts,gate,limits FROM runs ORDER BY id DESC LIMIT 1').get()
  const resolution=db.prepare('SELECT digest FROM graph_resolutions WHERE run=?').get(run)
  if (!row || row.id!==run || row.engine!==pkg.version || typeof row.recorded!=='string' ||
      !hex(row.digest) || !hex(resolution?.digest)) throw Error('Missing current graph')
  if (snapshot && (row.digest!==snapshot.sourceDigest || row.counts!==JSON.stringify(snapshot.counts) ||
    row.gate!==JSON.stringify(snapshot.gate) || row.limits!==JSON.stringify(snapshot.limits) ||
    resolution.digest!==snapshot.resolution?.digest)) throw Error('Graph metadata differs')
  result.update(JSON.stringify([row,resolution]))
  function rows<T>(sql:string,expected:T[]|undefined,fields:(item:T)=>unknown[]) {
    let i=0
    result.update(sql)
    for (const entry of db.prepare(sql).iterate(run)) {
      const line=JSON.stringify(Object.values(entry))
      if (expected && (i>=expected.length || line!==JSON.stringify(fields(expected[i])))) throw Error('Graph changed')
      result.update(line)
      i++
    }
    if (expected && i!==expected.length) throw Error('Graph incomplete')
  }
  rows('SELECT id,kind,file,line FROM nodes WHERE run=? ORDER BY rowid',snapshot?.nodes,n=>[n.id,n.kind,n.file,n.line])
  rows('SELECT src,dst,kind FROM edges WHERE run=? ORDER BY rowid',snapshot?.edges,e=>[e.from,e.to,e.kind])
  rows('SELECT rule,severity,file,line,message FROM findings WHERE run=? ORDER BY rowid',snapshot?.findings,
    f=>[f.rule,f.severity,f.file,f.line,f.message])
  rows('SELECT name,value,file,line,uses FROM tokens WHERE run=? ORDER BY rowid',snapshot?.tokens,
    t=>[t.name,t.value,t.file,t.line,t.uses])
  return {recorded:row.recorded,source:row.digest,signature:result.digest('hex')}
}

function proof(root:string,db:DatabaseSync,digest:string,sum:string,run:number,snapshot?:Snapshot) {
  const graph=graphProof(db,run,snapshot)
  const report=inspect(join(root,'.design-loop/cache/report-'+run+'.html'))
  if (!report || (snapshot && hash(render(snapshot,run,graph.recorded))!==report)) throw Error('Missing graph report')
  const state=db.prepare('SELECT digest,body FROM finding_history WHERE slot=1').get()
  if (state?.digest!==digest || typeof state.body!=='string') throw Error('Missing comparison')
  // Bind the exact set of discovery rows to this publication. The reader
  // also recalculates each row's checksum and checks current source bytes.
  const index=createHash('sha256')
  for (const row of db.prepare('SELECT key,checksum FROM discovery_index ORDER BY key').iterate())
    index.update(JSON.stringify([row.key,row.checksum])+'\n')
  const views=replayViews(root,db,snapshot ? new Set() : capture)
  const value=hash(JSON.stringify([format,pkg.version,digest,sum,run,graph.signature,report,
    views.signature,index.digest('hex'),hash(state.body),authoring(root)]))
  return {value,views,history:state.body,source:graph.source}
}

// Called only inside the writer's existing baseline transaction, after views
// and discovery rows were published. An optional optimization must not veto
// an otherwise valid publication, for example on unsupported metadata.
export function rememberReplay(root:string,db:DatabaseSync,snapshot:Snapshot,digest:string,sum:string,run:number) {
  if (!db.isTransaction) throw Error('A replay receipt requires an active publication transaction')
  let value:string
  try {value=proof(root,db,digest,sum,run,snapshot).value}
  catch {return}
  const columns=db.prepare('PRAGMA table_info(init_replay)').all()
  if (columns.length && !same(columns.map(c=>c.name),['slot','digest','receipt'])) return
  db.exec('CREATE TABLE IF NOT EXISTS init_replay (slot INTEGER PRIMARY KEY CHECK(slot=1), digest TEXT NOT NULL, receipt TEXT NOT NULL)')
  const stored=db.prepare('SELECT digest,receipt FROM init_replay WHERE slot=1').get()
  if (stored?.digest!==digest || stored.receipt!==value)
    db.prepare('INSERT OR REPLACE INTO init_replay(slot,digest,receipt) VALUES(1,?,?)').run(digest,value)
}

function candidate(root:string,db:DatabaseSync,sources:Sources,fingerprint:()=>string) {
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='init_replay'").get()) return
  const dbFile=lstatSync(join(root,'.design-loop/state.sqlite'))
  if (!dbFile.isFile() || dbFile.nlink!==1) return
  const record=db.prepare('SELECT digest,receipt FROM init_replay WHERE slot=1').get()
  const last=db.prepare('SELECT digest,checksum,run FROM baselines ORDER BY id DESC LIMIT 1').get()
  if (!last || !record || !hex(record.receipt) || !hex(last.digest) || last.digest!==record.digest ||
      !hex(last.checksum) || typeof last.run!=='number' || !Number.isSafeInteger(last.run) || last.run<1) return
  const {digest,run,checksum}=last
  if (db.prepare('SELECT digest FROM runs WHERE id=?').get(run)?.digest!==sources.sourceDigest ||
    fingerprint()!==digest || readBundle(root,digest)!==checksum) return
  const indexing=validateIndex(db,sources.files)
  if (!indexing) return
  const {value,views,history,source}=proof(root,db,digest,checksum,run)
  if (value!==record.receipt || source!==sources.sourceDigest) return

  // Read only the exact buffers hashed above. A corrupt payload or a missing
  // cross-reference is a cache miss, never partial success.
  function parse<T>(path:string):T {
    const data=views.bodies.get(path)
    if (!data) throw Error('Required projection unavailable')
    return JSON.parse(data.toString('utf8'))
  }
  const data=parse<Baseline>('audits/baseline.json')
  const ledger=parse<{digest:string,sourceDigest:string,delta:Delta,coverage:string,included:unknown[]}>('audits/coverage.json')
  const backlog=parse<{digest:string,findings:Finding[],top:Finding[]}>('backlog/findings.json')
  const prior:RecurrenceHistory=JSON.parse(history)
  const {areas,workflow,coverageDetail}=data
  if (data.version!==1 || data.engine!==pkg.version || data.digest!==digest || data.sourceDigest!==source ||
      !areas || !Array.isArray(areas) || !areas.every(a=>typeof a.id==='string' && views.owners.has(areaNotePath(a.id))) ||
      views.files.filter(name=>name.startsWith('.design-loop/areas/')).length!==areas.length ||
      !workflow || workflow.sourceDigest!==source || workflow.engine!==pkg.version || !Array.isArray(workflow.traces) ||
      !coverageDetail || !same(coverageDetail,sources.coverage) || !Array.isArray(data.findings) ||
      data.counts.findings!==data.findings.length || !Array.isArray(data.stages) || !Array.isArray(data.limits) ||
      ledger.digest!==digest || ledger.sourceDigest!==source || ledger.included.length!==sources.files.size ||
      !['unsupported','partial','scanned'].includes(ledger.coverage) ||
      !['initial','reindexed','compared'].includes(ledger.delta.mode) || !Array.isArray(ledger.delta.areas) ||
      backlog.digest!==digest || !same(backlog.findings,data.findings) || !Array.isArray(backlog.top) ||
      prior.version!==1 || prior.digest!==digest || prior.engine!==pkg.version || prior.report?.digest!==digest ||
      !Array.isArray(prior.series) || !Array.isArray(prior.report.items)) return
  const top=data.findings.slice(0,backlog.top.length)
  if (!same(top,backlog.top)) return
  const changes=prior.report
  if (hash(JSON.stringify(changes,null,2)+'\n')!==views.owners.get('backlog/recurrence.json')) return
  const learning=recommendations(root,data,changes)
  if (hash(JSON.stringify({...learning,digest},null,2)+'\n')!==views.owners.get('learning/recommendations.json')) return
  const saved={...visible(digest),run,reused:true,files:views.files,updated:[] as string[],preserved:views.preserved}
  return {...data,delta:ledger.delta,indexing,workflow,changes,learning,coverage:ledger.coverage,coverageDetail,areas,top,
    reviewId:'init-'+digest.slice(0,20),readOnly:false,saved}
}

/** A successful warm init is a read-only operation on the published revision. */
export async function replay(root:string,sources:Sources,fingerprint:()=>string,current:()=>string) {
  let result
  try {
    result=await readIndexStore(root,db=>{
      db.exec('BEGIN')
      try {return candidate(root,db,sources,fingerprint)}
      finally {db.exec('ROLLBACK')}
    })
  } catch {return}
  if (!result) return
  if (current()!==result.digest) throw Error('Product changed during init. Retry on a stable revision.')
  return result
}
