// Qualification harness. No operation ever targets a real checkout or modifies an engine.
// Inputs must be trusted, self-contained release bundles and an optional offline test snapshot.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {closeSync, constants, cpSync, existsSync, fstatSync, lstatSync, mkdirSync, mkdtempSync,
  openSync, readFileSync, readdirSync, readSync, realpathSync, renameSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {isAbsolute, join, relative, sep} from 'node:path'
import {isDeepStrictEqual} from 'node:util'

const [previousArg,candidateArg,sourceArg,...extra]=process.argv.slice(2)
if (!previousArg || !candidateArg || extra.length) {
  throw Error('Usage: node tests/hosts/rollback.mjs PREVIOUS_ENGINE CANDIDATE_ENGINE [PREPARED_SNAPSHOT]')
}
const [previous,candidate]=[previousArg,candidateArg].map(file=>realpathSync(file))
const temporary=realpathSync(tmpdir())
if (sourceArg && !lstatSync(sourceArg).isDirectory()) throw Error('Use a prepared directory without links.')
const fixture=sourceArg ? realpathSync(sourceArg) : undefined
const inside=(path,base)=>{
  const rel=relative(base,path)
  return !isAbsolute(rel) && rel!=='..' && !rel.startsWith('..'+sep)
}
if (fixture && inside(temporary,fixture))
  throw Error('The temporary directory must be outside the prepared snapshot.')

// A snapshot includes every file and empty directory, even ignored local state.
// A busy database, link or mutable input invalidates this offline-copy protocol.
function inventory(root,omitLoop=false) {
  assert.ok(lstatSync(root).isDirectory(),'Snapshot directory required')
  const records=[],directories=['']
  const buffer=Buffer.allocUnsafe(65536)
  for (const prefix of directories) {
    for (const name of readdirSync(join(root,prefix)).sort()) {
      if (omitLoop && !prefix && name==='.design-loop') continue
      if (/^(?:\.git|node_modules|\.env(?:\..*)?|\.npmrc|\.netrc|\.ssh|\.gnupg|\.aws)$/i.test(name))
        throw Error('Pass an isolated, sanitized input without checkout metadata, dependencies or private settings.')
      if (/^(?:state|analysis)\.sqlite(?:-(?:wal|shm|journal)|\.tmp)$/.test(name))
        throw Error('Obtain a quiescent, consistent database snapshot before qualification.')
      const path=prefix+name,absolute=join(root,path),entry=lstatSync(absolute)
      if (entry.isDirectory()) {
        directories.push(path+'/')
        records.push([path+'/'])
        continue
      }
      if (!entry.isFile() || entry.nlink!==1) throw Error('Use only ordinary, unlinked snapshot files.')
      const fd=openSync(absolute,constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
      try {
        const start=fstatSync(fd)
        assert.equal(entry.dev,start.dev)
        assert.equal(entry.ino,start.ino)
        const hash=createHash('sha256')
        let offset=0
        while (offset<start.size) {
          const n=readSync(fd,buffer,0,Math.min(buffer.length,start.size-offset),offset)
          if (!n) throw Error('Unexpected end of snapshot file.')
          hash.update(buffer.subarray(0,n))
          offset+=n
        }
        const end=fstatSync(fd)
        if (end.size!==start.size || end.mtimeMs!==start.mtimeMs || end.nlink!==1) throw Error('Snapshot changed during qualification.')
        records.push([path,hash.digest('hex')])
      } finally {closeSync(fd)}
    }
  }
  return {
    files:records.filter(row=>row.length===2).length,
    digest:createHash('sha256').update(JSON.stringify(records)).digest('hex'),
  }
}

function copyVerified(from,to,before=inventory(from)) {
  assert.equal(existsSync(to),false,'Destination already exists')
  cpSync(from,to,{recursive:true,force:false,errorOnExist:true})
  assert.deepEqual(inventory(to),before,'Snapshot did not round-trip')
  assert.deepEqual(inventory(from),before,'Test input changed while copied')
}
const supplied=fixture && inventory(fixture)
const scratch=mkdtempSync(join(temporary,'design-loop-qualification-'))
const app=join(scratch,'app'),loop=join(app,'.design-loop')
function run(engine,root,op,expected=0) {
  const args=op==='--version'?[op]:[op,'--json','--root',root]
  // The 1 MiB child-process stdout limit is too small for real product graphs.
  const output=join(scratch,'last-output')
  const out=openSync(output,'w',0o600)
  let child
  try {
    child=spawnSync(process.execPath,[engine,...args],{
      cwd:scratch,encoding:'utf8',stdio:['ignore',out,'pipe'],timeout:300_000,
    })
  } finally {closeSync(out)}
  if (child.error) throw child.error
  assert.equal(child.status,expected,'Unexpected '+op+' result')
  if (expected!==0) {
    assert.ok(/Unrecognized product map record/.test(child.stderr),'Refusal must concern the newer manifest')
    return
  }
  const raw=readFileSync(output,'utf8')
  if (op==='--version') return raw.trim()
  try {return JSON.parse(raw)} catch {throw Error('Invalid JSON returned by '+op)}
}
function current(engine,digest) {
  const status=run(engine,app,'status')
  assert.equal(status.baseline.state,'current')
  assert.equal(status.baseline.digest,digest)
  return status
}

try {
  const oldVersion=run(previous,scratch,'--version')
  const newVersion=run(candidate,scratch,'--version')
  assert.match(oldVersion,/^0\.5\.\d+/,'Previous release must be 0.5.x')
  assert.match(newVersion,/^(?:0\.[6-9]|1\.\d+)\./,'Use a candidate with the expanded manifest')
  if (fixture) copyVerified(fixture,app,supplied)
  else {
    mkdirSync(app)
    writeFileSync(join(app,'Card.tsx'),'export function Card(){return <article>Demo</article>}')
    writeFileSync(join(app,'theme.css'),':root{--space-small:4px}.card{padding:var(--space-small)}')
  }
  const sources=inventory(app,true)
  mkdirSync(join(loop,'knowledge'),{recursive:true})
  // Only the disposable copy receives the markers. Leave existing evidence intact.
  const marker=join(loop,'knowledge','rollback-check.md')
  writeFileSync(marker,'Owner note from before the upgrade.\n',{flag:'wx'})
  if (!existsSync(join(loop,'PRODUCT.md')))
    writeFileSync(join(loop,'PRODUCT.md'),'# Owner product note\n',{flag:'wx'})
  const first=run(previous,app,'init')
  assert.equal(first.engine,oldVersion)
  assert.ok(first.counts.files>0)
  const oldStatus=current(previous,first.digest)
  const oldHistory=run(previous,app,'history')
  const prior=inventory(loop)
  const oldCopy=join(scratch,'before')
  copyVerified(loop,oldCopy,prior)

  const next=run(candidate,app,'init')
  assert.equal(next.engine,newVersion)
  assert.equal(next.sourceDigest,first.sourceDigest,'Upgrade changed the indexed source set')
  assert.notEqual(next.digest,first.digest)
  assert.deepEqual(inventory(app,true),sources,'Upgrade changed product files')
  assert.equal(readFileSync(marker,'utf8'),'Owner note from before the upgrade.\n')
  if (!fixture) assert.equal(readFileSync(join(loop,'PRODUCT.md'),'utf8'),'# Owner product note\n')
  for (const name of ['design-system/catalog.json','storybook/plan.json']) {
    assert.equal(existsSync(join(oldCopy,name)),false)
    assert.ok(existsSync(join(loop,name)))
  }
  const post=join(loop,'knowledge','after-upgrade.md')
  writeFileSync(post,'Newer work remains with the newer state.\n',{flag:'wx'})
  const newStatus=current(candidate,next.digest)
  const newHistory=run(candidate,app,'history')
  const upgraded=inventory(loop)
  const probe=join(scratch,'probe')
  copyVerified(app,probe)
  const probeState=inventory(probe)
  assert.notEqual(run(previous,probe,'status').baseline.state,'current')
  run(previous,probe,'init',2)
  assert.deepEqual(inventory(probe),probeState,'An unsupported downgrade modified files')
  assert.deepEqual(inventory(loop),upgraded)

  // Keep the newer state adjacent to, but outside, the selected product.
  const parked=join(scratch,'after')
  const restored=join(scratch,'restore')
  copyVerified(oldCopy,restored,prior)
  renameSync(loop,parked)
  try {renameSync(restored,loop)} catch(error) {renameSync(parked,loop);throw error}
  assert.deepEqual(inventory(loop),prior)
  assert.deepEqual(inventory(parked),upgraded)
  // Avoid dumping project content into CI logs on a mismatch.
  assert.ok(isDeepStrictEqual(current(previous,first.digest),oldStatus),'Prior status changed')
  assert.ok(isDeepStrictEqual(run(previous,app,'history'),oldHistory),'Prior history changed')
  const replay=run(previous,app,'init')
  assert.equal(replay.digest,first.digest)
  assert.equal(replay.saved.reused,true)
  assert.deepEqual(inventory(loop),prior,'Old replay did not preserve database and evidence bytes')
  assert.equal(existsSync(post),false)

  // Restore the parked candidate to prove that work after the backup survived.
  renameSync(loop,join(scratch,'previous-restored'))
  renameSync(parked,loop)
  assert.ok(isDeepStrictEqual(current(candidate,next.digest),newStatus),'Candidate status changed')
  assert.ok(isDeepStrictEqual(run(candidate,app,'history'),newHistory),'Candidate history changed')
  assert.equal(readFileSync(post,'utf8'),'Newer work remains with the newer state.\n')
  assert.deepEqual(inventory(loop),upgraded)
  assert.deepEqual(inventory(oldCopy),prior)
  assert.deepEqual(inventory(app,true),sources)
  if (fixture) assert.deepEqual(inventory(fixture),supplied)
  console.log(JSON.stringify({ok:true,previous:oldVersion,candidate:newVersion,sourceFiles:sources.files,
    indexed:first.counts.files,areas:first.areas.length,checked:oldStatus.survey?.counts?.['source-checked'],
    priorFiles:prior.files,upgradedFiles:upgraded.files,refusedDirectDowngrade:true,
    restoredOriginalBytes:true,restoredCandidateBytes:true,sourceUnchanged:true}))
} finally {
  rmSync(scratch,{recursive:true,force:true})
}
