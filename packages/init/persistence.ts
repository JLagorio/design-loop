import { createHash } from 'node:crypto'
import { lstatSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { history, lastBaseline, rememberBaseline, save } from '../store/index.js'
import type { Snapshot } from '../core/index.js'
import { checkViews,prepareViews } from './views.js'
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

function visible(digest:string) {
  const archive = paths(digest)
  return {
    archive, directory:'.design-loop', report:'.design-loop/reports/baseline.html',
    graph:'.design-loop/intelligence/application-graph.json', profile:'.design-loop/audits/profile.json',
    baseline:'.design-loop/audits/baseline.json', coverage:'.design-loop/audits/coverage.json',
    backlog:'.design-loop/backlog/findings.json', state:'.design-loop/state.sqlite', reviewPlan:archive.reviewPlan
  }
}

export async function persist(root:string, snapshot:Snapshot, digest:string, contents:Contents, views:Record<string,string>) {
  const publication = prepareViews(root,{
    ...views,'reports/baseline.html':contents.report,'audits/baseline.json':contents.baseline,
    'audits/profile.json':contents.profile,'backlog/findings.json':contents.backlog
  })
  await publication.preflight()
  const last = (await history(root)).runs[0]
  const sum = checksum(contents)
  const output = paths(digest)
  const target = join(root,output.directory)
  const prior = lstatSync(target,{throwIfNoEntry:false})
  if (prior && (!prior.isDirectory() || checksum(readBundle(root,digest)) !== sum))
    throw Error('Existing baseline differs. Preserve or move ' + output.directory + ' before retrying.')
  const same = last && last.sourceDigest === snapshot.sourceDigest && last.engine === snapshot.engine &&
    JSON.stringify(last.gate) === JSON.stringify(snapshot.gate)
  const {run} = same ? last : await save(root,snapshot).catch(error=>{
    if (error.code==='EEXIST') throw Error('Graph report already exists outside this history. Restore the matching state.sqlite or preserve the previous cache and generated views outside .design-loop before retrying.')
    throw error
  })
  if (!prior) {
    const stage = mkdtempSync(join(root,'.design-loop/cache/.init-'))
    try {
      for (const k of keys) writeFileSync(join(stage,parts[k]),contents[k],{flag:'wx',mode:0o600})
      renameSync(stage,target)
    } finally { rmSync(stage,{recursive:true,force:true}) }
  }
  let committed = false
  try {
    await rememberBaseline(root,digest,sum,run,publication.publish)
    committed = true
  } finally { publication.finish(committed) }
  const {files,updated,preserved} = publication
  return {...visible(digest),run,reused:!!prior && !updated.length,files,updated,preserved}
}

export async function baselineStatus(root:string, fingerprint:()=>string) {
  const latest = await lastBaseline(root)
  if (!latest) return {state:'missing'}
  const {digest,checksum:sum,run} = latest
  const result = {...visible(digest),digest,run}
  try {
    if (checksum(readBundle(root,digest)) !== sum) return {...result,state:'damaged'}
    if (fingerprint() !== digest) return {...result,state:'stale'}
    if (!await checkViews(root)) return {...result,state:'damaged'}
  } catch { return {...result,state:'damaged'} }
  return {...result,state:'current'}
}
