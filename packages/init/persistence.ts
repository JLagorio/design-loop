import { createHash } from 'node:crypto'
import { lstatSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { history, lastBaseline, rememberBaseline, save } from '../store/index.js'
import type { Snapshot } from '../core/index.js'
import { Records } from '../../skills/design-loop/scripts/records.mjs'

const parts = {
  report:'baseline.html', baseline:'baseline.json', graph:'inventory.json', profile:'profile.json',
  backlog:'backlog.json', reviewPlan:'review-plan.json'
} as const
type Contents = Record<keyof typeof parts,string>
const folder = (digest:string) => '.design-loop/cache/init-' + digest.slice(0,20)
const keys = Object.keys(parts) as (keyof Contents)[]
const checksum = (data:Contents) => {
  const hash = createHash('sha256')
  for (const k of keys) hash.update(k + ':' + Buffer.byteLength(data[k]) + ':').update(data[k])
  return hash.digest('hex')
}

function readBundle(root:string, digest:string) {
  const records = new Records(root)
  const data = {} as Contents
  for (const key of keys) {
    const file = records.path(folder(digest) + '/' + parts[key])
    const meta = lstatSync(file)
    if (!meta.isFile() || meta.nlink !== 1 || meta.size > 128 * 1024 * 1024) throw Error('Unsafe baseline entry')
    data[key] = readFileSync(file,'utf8')
  }
  return data
}

function paths(digest:string) {
  const dir = folder(digest)
  return {directory:dir, ...Object.fromEntries(keys.map(k => [k,dir + '/' + parts[k]])) as Contents}
}

export async function persist(root:string, snapshot:Snapshot, digest:string, contents:Contents) {
  const last = (await history(root)).runs[0]
  const sum = checksum(contents)
  const output = paths(digest)
  const target = join(root,output.directory)
  const prior = lstatSync(target,{throwIfNoEntry:false})
  if (prior && (!prior.isDirectory() || checksum(readBundle(root,digest)) !== sum))
    throw Error('Existing baseline differs. Preserve or move ' + output.directory + ' before retrying.')
  const same = last && last.sourceDigest === snapshot.sourceDigest && last.engine === snapshot.engine &&
    JSON.stringify(last.gate) === JSON.stringify(snapshot.gate)
  const {run} = same ? last : await save(root,snapshot)
  if (!prior) {
    const stage = mkdtempSync(join(root,'.design-loop/cache/.init-'))
    try {
      for (const k of keys) writeFileSync(join(stage,parts[k]),contents[k],{flag:'wx',mode:0o600})
      renameSync(stage,target)
    } finally { rmSync(stage,{recursive:true,force:true}) }
  }
  await rememberBaseline(root,digest,sum,run)
  return {...output,run,reused:!!prior}
}

export async function baselineStatus(root:string, fingerprint:()=>string) {
  const latest = await lastBaseline(root)
  if (!latest) return {state:'missing'}
  const {digest,checksum:sum,run} = latest
  const result = {...paths(digest),digest,run}
  try {
    if (checksum(readBundle(root,digest)) !== sum) return {...result,state:'damaged'}
  } catch { return {...result,state:'damaged'} }
  return {...result,state:fingerprint() === digest ? 'current' : 'stale'}
}
