import { closeSync, fstatSync, lstatSync, mkdirSync, openSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { Snapshot } from '../core/index.js'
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

function storage(root: string, create: boolean) {
  let dir = root
  for (const segment of folder.split('/')) {
    dir = join(dir, segment)
    const meta = lstatSync(dir,{throwIfNoEntry:false})
    if (!meta && create) mkdirSync(dir,{mode:0o700})
    else if (!meta) return
    else if (!meta.isDirectory()) throw Error('Expected local cache directories without links')
  }
  const file = join(dir, 'analysis.sqlite')
  for (const suffix of ['', '-journal', '-wal', '-shm', '.tmp']) {
    const meta = lstatSync(file+suffix,{throwIfNoEntry:false})
    if (meta && (!meta.isFile() || meta.nlink !== 1)) throw Error('Unsafe cache file')
  }
  if (!create && !lstatSync(file,{throwIfNoEntry:false})) return
  if (create && !lstatSync(join(dir,'.gitignore'),{throwIfNoEntry:false}))
    writeFileSync(join(dir,'.gitignore'), '*\n', {flag:'wx',mode:0o600})
  return file
}

async function connect(root: string, create: boolean) {
  const file = storage(root, create)
  if (!file) return
  const fresh = !lstatSync(file,{throwIfNoEntry:false})
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(file,{readOnly:!create})
  try {
    db.exec('PRAGMA trusted_schema = OFF; PRAGMA busy_timeout = 2000;')
    if (fresh && create) db.exec('BEGIN IMMEDIATE;' + schema + 'COMMIT;')
    if (db.prepare('PRAGMA application_id').get()?.application_id !== app ||
        db.prepare('PRAGMA user_version').get()?.user_version !== 1)
      throw Error('Unrecognized cache. Preserve it and choose a clean application cache.')
    return db
  } catch (error) {
    db.close()
    throw error
  }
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
  return db.prepare('SELECT * FROM runs ORDER BY id DESC LIMIT ?').all(count).map(row => ({
    run:Number(row.id), recorded:row.recorded, engine:row.engine, sourceDigest:row.digest,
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
    return {
      previous:last, current:{sourceDigest:now.sourceDigest,engine:now.engine,counts:now.counts,gate:now.gate,limits:now.limits},
      sourceChanged:now.sourceDigest !== last.sourceDigest,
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

export async function rememberBaseline(root:string, digest:string, checksum:string, run:number) {
  const db = (await connect(root,true))!
  try {
    db.exec('BEGIN IMMEDIATE; CREATE TABLE IF NOT EXISTS baselines (id INTEGER PRIMARY KEY, digest TEXT NOT NULL, checksum TEXT NOT NULL, run INTEGER REFERENCES runs)')
    const prior = db.prepare('SELECT * FROM baselines ORDER BY id DESC LIMIT 1').get()
    if (!prior || prior.digest !== digest || prior.checksum !== checksum || prior.run !== run)
      db.prepare('INSERT INTO baselines VALUES(NULL,?,?,?)').run(digest,checksum,run)
    db.exec('COMMIT')
  } finally { db.close() }
}
