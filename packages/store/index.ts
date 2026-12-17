import { chmodSync, linkSync, mkdtempSync, rmSync, closeSync, fstatSync, lstatSync, mkdirSync, openSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { Snapshot } from '../core/index.js'
import type { RecurrenceHistory } from '../init/recurrence.js'
import { render } from './report.js'

const folder = '.design-loop/cache'
const app = 0x444c4f50
const schema = `
  CREATE TABLE runs (
    id INTEGER PRIMARY KEY, recorded TEXT NOT NULL, engine TEXT NOT NULL,
    digest TEXT NOT NULL, counts TEXT NOT NULL, gate TEXT NOT NULL, limits TEXT NOT NULL
  );
  CREATE TABLE nodes (run INTEGER REFERENCES runs, id TEXT, kind TEXT, file TEXT, line INTEGER,
    PRIMARY KEY (run, id));
  CREATE TABLE edges (run INTEGER REFERENCES runs, src TEXT, dst TEXT, kind TEXT,
    PRIMARY KEY (run, src, dst, kind));
  CREATE TABLE findings (run INTEGER REFERENCES runs, rule TEXT, severity TEXT, file TEXT, line INTEGER, message TEXT);
  CREATE INDEX finding_run ON findings(run);
  CREATE TABLE tokens (run INTEGER REFERENCES runs, name TEXT, value TEXT, file TEXT, line INTEGER, uses INTEGER);
  CREATE INDEX token_run ON tokens(run);
  PRAGMA application_id = ${app};
  PRAGMA user_version = 1;`

const localIgnore = [
  '# Local Design Loop runtime files', '/cache/', '/state.sqlite', '/state.sqlite-*', '/dispatch/', ''
].join('\n')

function storage(root: string, create: boolean) {
  const dir = join(root,'.design-loop')
  const cache = join(root,folder)
  for (const path of [dir,cache]) {
    const meta = lstatSync(path,{throwIfNoEntry:false})
    if (!meta && create) mkdirSync(path,{mode:0o700})
    else if (meta && !meta.isDirectory()) throw Error('Expected local cache directories without links')
  }
  const file = join(dir,'state.sqlite')
  const legacy = join(cache,'analysis.sqlite')
  const present = (path:string) => !!lstatSync(path,{throwIfNoEntry:false})
  for (const path of [file,...(!present(file) ? [legacy] : [])]) {
    for (const suffix of ['', '-journal', '-wal', '-shm', '.tmp']) {
      const meta = lstatSync(path+suffix,{throwIfNoEntry:false})
      if (meta && (!meta.isFile() || meta.nlink !== 1 || (suffix && !present(path)))) throw Error('Unsafe cache file')
    }
  }
  const exists = present(file)
  const migrate = !exists && present(legacy)
  if (!create && !exists && !migrate) return
  if (create) {
    for (const [path,body] of [[join(dir,'.gitignore'),localIgnore],[join(cache,'.gitignore'),'*\n']]) {
      if (!present(path)) writeFileSync(path,body,{flag:'wx',mode:0o600})
    }
  }
  return {file,legacy,cache,exists,migrate}
}

function validate(db:DatabaseSync) {
  if (db.prepare('PRAGMA application_id').get()?.application_id !== app ||
      db.prepare('PRAGMA user_version').get()?.user_version !== 1)
    throw Error('Unrecognized cache. Preserve it and choose a clean application cache.')
}

async function connect(root: string, create: boolean) {
  const paths = storage(root,create)
  if (!paths) return
  const {file,legacy,cache,exists,migrate} = paths
  const { DatabaseSync,backup } = await import('node:sqlite')
  // Stage a complete SQLite file before publishing it. A v0.4.0 database is
  // always opened read-only, including on the first persistent upgrade.
  if (create && !exists) {
    const stage = mkdtempSync(join(cache,'.sqlite-'))
    const target = join(stage,'new.sqlite')
    try {
      if (migrate) {
        const original = new DatabaseSync(legacy,{readOnly:true})
        try {
          original.exec('PRAGMA trusted_schema = OFF')
          validate(original)
          await backup(original,target)
        } finally { original.close() }
      } else {
        const fresh = new DatabaseSync(target)
        try { fresh.exec('BEGIN IMMEDIATE;' + schema + 'COMMIT;') }
        finally { fresh.close() }
      }
      chmodSync(target,0o600)
      // Publish only if still absent. A concurrent creator may have won.
      try { linkSync(target,file) }
      catch (error) { if ((error as NodeJS.ErrnoException).code!=='EEXIST') throw error }
    } finally { rmSync(stage,{recursive:true,force:true}) }
    storage(root,false)
  }
  const db = new DatabaseSync(!create && migrate ? legacy : file,{readOnly:!create})
  try {
    db.exec('PRAGMA trusted_schema = OFF; PRAGMA busy_timeout = 2000;')
    validate(db)
    return db
  } catch (error) {
    db.close()
    throw error
  }
}

// The discovery index shares the existing path, ownership and schema checks.
// Open read-only, including when the only database is a legacy snapshot.
export async function readIndexStore<T>(root:string,read:(db:DatabaseSync)=>T) {
  const db=await connect(root,false)
  try { return db ? read(db) : undefined }
  finally { db?.close() }
}

export async function save(root: string, data: Snapshot) {
  const db = (await connect(root,true))!
  const recorded = new Date().toISOString()
  try {
    // Take the writer lock before reserving a report name so a concurrent reader
    // cannot strand a report whose database transaction never committed.
    db.exec('BEGIN EXCLUSIVE')
    const run = Number(db.prepare('INSERT INTO runs VALUES(NULL,?,?,?,?,?,?)').run(recorded,data.engine,
      data.sourceDigest,JSON.stringify(data.counts),JSON.stringify(data.gate),JSON.stringify(data.limits)).lastInsertRowid)
    // Keep the v1 runs schema and the source-only digest intact on upgrades.
    if (data.resolution) {
      db.exec('CREATE TABLE IF NOT EXISTS graph_resolutions (run INTEGER PRIMARY KEY REFERENCES runs, digest TEXT NOT NULL)')
      db.prepare('INSERT INTO graph_resolutions VALUES(?,?)').run(run,data.resolution.digest)
    }
    const node = db.prepare('INSERT INTO nodes VALUES(?,?,?,?,?)')
    for (const n of data.nodes) node.run(run,n.id,n.kind,n.file,n.line)
    const edge = db.prepare('INSERT INTO edges VALUES(?,?,?,?)')
    for (const e of data.edges) edge.run(run,e.from,e.to,e.kind)
    const finding = db.prepare('INSERT INTO findings VALUES(?,?,?,?,?,?)')
    for (const f of data.findings) finding.run(run,f.rule,f.severity,f.file,f.line,f.message)
    const token = db.prepare('INSERT INTO tokens VALUES(?,?,?,?,?,?)')
    for (const t of data.tokens) token.run(run,t.name,t.value,t.file,t.line,t.uses)
    const report = folder + '/report-' + run + '.html'
    const body = render(data,run,recorded)
    const path = join(root,report)
    const fd = openSync(path,'wx',0o600)
    try {
      writeFileSync(fd,body)
      db.exec('COMMIT')
    } catch (error) {
      const created = fstatSync(fd)
      const current = lstatSync(path,{throwIfNoEntry:false})
      if (current && current.dev === created.dev && current.ino === created.ino) unlinkSync(path)
      throw error
    } finally { closeSync(fd) }
    return {run, recorded, report}
  } finally { db.close() }
}

function recent(db: DatabaseSync, count: number) {
  const hasResolution = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='graph_resolutions'").get()
  const sql = hasResolution
    ? 'SELECT runs.*, r.digest AS resolution FROM runs LEFT JOIN graph_resolutions r ON r.run=runs.id'
    : 'SELECT * FROM runs'
  return db.prepare(sql+' ORDER BY id DESC LIMIT ?').all(count).map(row => ({
    run:Number(row.id), recorded:row.recorded, engine:row.engine, sourceDigest:row.digest,
    resolutionDigest:typeof row.resolution==='string' ? row.resolution : undefined,
    counts:JSON.parse(String(row.counts)), gate:JSON.parse(String(row.gate)), limits:JSON.parse(String(row.limits))
  }))
}

export async function history(root: string) {
  const db = await connect(root,false)
  try { return {runs:db ? recent(db,50) : []} }
  finally { db?.close() }
}

// Compare multisets so repeated declarations and findings are counted exactly once per occurrence.
function difference(previous: unknown[][], current: unknown[][]) {
  const counts = new Map<string,number>()
  for (const [items,weight] of [[previous,-1],[current,1]] as const) {
    for (const item of items) {
      const key = JSON.stringify(item)
      counts.set(key,(counts.get(key) ?? 0)+weight)
    }
  }
  const added:unknown[][] = [], removed:unknown[][] = []
  for (const [key,n] of [...counts].sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0)) {
    for (let i=0; i<Math.abs(n); i++) (n>0 ? added : removed).push(JSON.parse(key))
  }
  return {added,removed}
}

export async function drift(root: string, now: Snapshot) {
  const db = await connect(root,false)
  try {
    const last = db && recent(db,1)[0]
    if (!db || !last) throw Error('No snapshot. Start with scan --write to record a local baseline.')
    const prior = (sql:string) => db.prepare(sql).all(last.run).map(row => Object.values(row))
    const resolutionDigest = now.resolution?.digest
    const resolutionChanged = resolutionDigest !== last.resolutionDigest
    return {
      previous:last, current:{sourceDigest:now.sourceDigest,resolutionDigest,engine:now.engine,counts:now.counts,gate:now.gate,limits:now.limits},
      sourceChanged:now.sourceDigest !== last.sourceDigest || resolutionChanged, resolutionChanged,
      nodes:difference(prior('SELECT id,kind FROM nodes WHERE run=?'),now.nodes.map(n=>[n.id,n.kind])),
      edges:difference(prior('SELECT src,dst,kind FROM edges WHERE run=?'),now.edges.map(e=>[e.from,e.to,e.kind])),
      findings:difference(prior('SELECT rule,severity,file,line,message FROM findings WHERE run=?'),
        now.findings.map(f=>[f.rule,f.severity,f.file,f.line,f.message])),
      tokens:difference(prior('SELECT name,value,file,line,uses FROM tokens WHERE run=?'),
        now.tokens.map(t=>[t.name,t.value,t.file,t.line,t.uses]))
    }
  } finally { db?.close() }
}

// A baseline includes signals outside the legacy graph (e.g. a Cargo manifest).
// Keep the relationship in an additive table so existing v1 databases still open.
export async function lastBaseline(root:string) {
  const db = await connect(root,false)
  if (!db) return
  try {
    if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='baselines'").get()) return
    const row = db.prepare('SELECT digest, checksum, run FROM baselines ORDER BY id DESC LIMIT 1').get()
    if (!row) return
    if (![row.digest,row.checksum].every(v => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)))
      throw Error('Invalid baseline reference')
    return {digest:String(row.digest), checksum:String(row.checksum), run:Number(row.run)}
  } finally { db.close() }
}

export async function readRecurrence(root:string):Promise<RecurrenceHistory|undefined> {
  const db = await connect(root,false)
  try {
    if (!db || !db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='finding_history'").get()) return
    const row = db.prepare('SELECT digest, body FROM finding_history WHERE slot=1').get()
    if (!row) throw Error('Missing recurrence history. Preserve the last successful baseline before retrying.')
    const data:RecurrenceHistory = JSON.parse(String(row.body))
    if (data?.version!==1 || data.digest!==row.digest || data.report?.digest!==row.digest ||
      data.report.version!==1 || !Array.isArray(data.series) || !Array.isArray(data.report.items) || typeof data.engine!=='string')
      throw Error('Invalid recurrence history. Preserve the last successful baseline before retrying.')
    return data
  } finally { db?.close() }
}

function rememberRecurrence(db:DatabaseSync,digest:string,history:RecurrenceHistory,expected?:string) {
  if (history.digest!==digest || history.report.digest!==digest) throw Error('Recurrence and baseline digests differ')
  db.exec('CREATE TABLE IF NOT EXISTS finding_history (slot INTEGER PRIMARY KEY CHECK(slot=1), digest TEXT NOT NULL, body TEXT NOT NULL)')
  const body = JSON.stringify(history)
  const prior = db.prepare('SELECT digest, body=? AS identical FROM finding_history WHERE slot=1').get(body)
  // Another init may have completed while this process was analyzing the source.
  // Accept identical retries, but never publish a comparison against stale data.
  if (prior?.digest===digest && prior.identical) return
  if (prior?.digest!==expected) throw Error('Recurrence history changed during analysis. Retry init.')
  db.prepare('INSERT OR REPLACE INTO finding_history VALUES(1,?,?)').run(digest,body)
}

export async function rememberBaseline(root:string, digest:string, checksum:string, run:number,
  publish:(db:DatabaseSync)=>void, recurrence?:{history:RecurrenceHistory,expected?:string}) {
  const db = (await connect(root,true))!
  try {
    db.exec('BEGIN IMMEDIATE; CREATE TABLE IF NOT EXISTS baselines (id INTEGER PRIMARY KEY, digest TEXT NOT NULL, checksum TEXT NOT NULL, run INTEGER REFERENCES runs)')
    if (recurrence) rememberRecurrence(db,digest,recurrence.history,recurrence.expected)
    publish(db)
    const prior = db.prepare('SELECT * FROM baselines ORDER BY id DESC LIMIT 1').get()
    if (!prior || prior.digest !== digest || prior.checksum !== checksum || prior.run !== run)
      db.prepare('INSERT INTO baselines VALUES(NULL,?,?,?)').run(digest,checksum,run)
    db.exec('COMMIT')
  } finally { db.close() }
}

export async function viewManifest(root:string) {
  const db = await connect(root,false)
  try {
    if (!db || !db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='generated_files'").get()) return
    return db.prepare('SELECT path, hash FROM generated_files').all().map(r=>({path:String(r.path),hash:String(r.hash)}))
  } finally { db?.close() }
}
