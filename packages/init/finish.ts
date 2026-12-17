import {createHash} from 'node:crypto'
import {linkSync,lstatSync,mkdtempSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {basename,join} from 'node:path'
import {Records} from '../../skills/design-loop/scripts/records.mjs'
import {productRoot} from '../core/config.js'
import {viewManifest} from '../store/index.js'
import {initStatus} from './index.js'
import {areaNotePath} from './notes.js'
import {checkSurvey,managedCoverage,read,type Detail} from './survey.js'
import {renderProductReport} from './product-report.js'
import type {ProductReport} from './finish-types.js'
import type {Baseline} from './types.js'

const hash=(bytes:string|Buffer)=>createHash('sha256').update(bytes).digest('hex')
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)
const roleNames=['engineering','design']

// A generic pass, an unrelated task or a single reviewer cannot close an init.
function reviewStatus(db:Records,planPath:string,digest:string,files:string[],areas:number):ProductReport['review'] {
  const id='init-'+digest.slice(0,20)
  const review={id,files:files.length,areas,state:'pending',roles:roleNames.map(role=>({role,state:'pending'}))}
  try {
    const plan=db.json(planPath)
    if (plan.id!==id || plan.task!==id || plan.kind!=='init' || !same(plan.files,files) ||
        !same(plan.roles,roleNames)) throw Error('Unexpected review plan')
    const dir='.design-loop/dispatch/'+id+'/'
    const receipt='.design-loop/reviews/'+id+'.json'
    if (db.has(receipt)) {
      const pass=db.gate(id)
      const manifest=db.json(dir+'manifest.json')
      if (pass.kind!=='init'||pass.task!==id||pass.reviewers?.length!==2||manifest.id!==id||
          manifest.task!==id||manifest.kind!=='init'||pass.subject.digest!==db.snapshot(files).digest)
        throw Error('Wrong review subject')
      for (const role of roleNames) {
        const packet=db.json(dir+role+'/packet.json')
        if (!same(packet.cases,plan.cases)||packet.goal!==plan.goal||packet.subject.digest!==pass.subject.digest||
            !pass.reviewers.some((r:{role:string,resultPath:string})=>r.role===role&&r.resultPath===packet.resultPath))
          throw Error('Wrong assignment')
      }
      review.state='verified'
      for (const row of review.roles) row.state='pass'
    } else if (db.has('.design-loop/dispatch/'+id)) {
      const entry=db.dispatches().find(r=>r.id===id)
      if (!entry?.assignments) throw Error('Incomplete dispatch')
      for (const row of review.roles) row.state=entry.assignments.find((a:{role:string})=>a.role===row.role)?.state??'blocked'
      if (entry.state!=='pending') review.state='blocked'
    }
  } catch {
    review.state='blocked'
    for (const row of review.roles) row.state='unverified'
  }
  return review
}

// A fulfilled report is immutable. A concurrent writer may only win with the same bytes.
function publish(root:string,path:string,body:string) {
  const parent=join(root,'.design-loop/reports')
  if (!lstatSync(parent).isDirectory()||realpathSync(parent)!==parent) throw Error('Unsafe reports folder')
  const matches=()=>{
    const bytes=read(root,path)
    if (bytes && !bytes.equals(Buffer.from(body))) throw Error('Existing product report differs. Preserve it before retrying.')
    return !!bytes
  }
  if (matches()) return false
  const temp=mkdtempSync(join(parent,'.publish-'))
  try {
    if (realpathSync(temp)!==temp) throw Error('Reports folder changed')
    const file=join(temp,'report')
    writeFileSync(file,body,{flag:'wx',mode:0o600})
    try {linkSync(file,join(root,path))}
    catch (err) {
      if ((err as NodeJS.ErrnoException).code==='EEXIST' && matches()) return false
      throw err
    }
  } finally {rmSync(temp,{force:true,recursive:true})}
  if (!matches()) throw Error('Missing report after publication')
  return true
}

export async function finish(root:string,options:{write?:boolean}={}) {
  root=productRoot(root)
  const status=await initStatus(root)
  if (status.state!=='current'||!('digest' in status)) throw Error('Baseline '+status.state+'. Run init on the current revision.')
  const {digest}=status
  const manifest=new Map((await viewManifest(root))?.map(v=>[v.path,v.hash]))
  function checked<T extends {digest:string}>(name:string) {
    const bytes=read(root,'.design-loop/'+name)
    if (!bytes || hash(bytes)!==manifest.get(name)) throw Error('Changed view. Refresh init.')
    const data=JSON.parse(bytes.toString('utf8')) as T
    if (data.digest!==digest) throw Error('Wrong view revision')
    return data
  }
  const baseline=checked<Baseline>('audits/baseline.json')
  const learning=checked<{digest:string,stats:ProductReport['learning']}>('learning/recommendations.json').stats
  const ledger=await managedCoverage(root)
  if (!ledger || ledger.digest!==digest || ledger.sourceDigest!==baseline.sourceDigest || !ledger.reviewSample)
    throw Error('Missing or inconsistent coverage record. Run init again.')
  const details=new Map<string,Detail>()
  const survey=checkSurvey(root,ledger,undefined,details)
  if (survey.state!=='current'||survey.digest!==digest) throw Error('Survey changed. Refresh init.')
  const stats=new Map(baseline.areas?.map(area=>[area.id,area]))
  const areas=survey.areas.map(area=>{
    const source=stats.get(area.id)
    if (!source) throw Error('Missing area in current baseline')
    const {files,components,findings}=source
    return {...area,page:areaNotePath(area.id),files,components,findings,...(details.get(area.id)??{sources:[]})}
  })
  const {files,areas:sample}=ledger.reviewSample
  const review=reviewStatus(new Records(root),status.reviewPlan,digest,files,sample.length)
  const gaps:string[]=[]
  const unsupported=!areas.length||ledger.coverage==='unsupported'
  if (unsupported) gaps.push('No supported production UI survey. Review this stack manually.')
  if (survey.remaining.length) gaps.push(survey.remaining.length+' areas still require current source accounts.')
  if (!ledger.enumerationComplete||ledger.skippedFiles) gaps.push('Source enumeration or indexing is incomplete. Inspect the coverage ledger.')
  const limited=ledger.included.filter(item=>item.area && item.status!=='indexed')
  if (limited.length) gaps.push(limited.length+' production '+(limited.length===1?'file requires':'files require')+
    ' manual syntax or markup review. See limited-markup and unsupported-syntax in the coverage ledger.')
  const investigation=unsupported?'unsupported':gaps.length?'partial':'complete'
  if (review.state!=='verified') gaps.push('Independent sample review is '+review.state+'.')
  gaps.push('A source account does not establish runtime behavior. Verify rendered journeys separately.')
  const data:ProductReport={product:basename(root),digest,engine:baseline.engine,baseline,areas,learning,review,
    survey:survey.counts,investigation,gaps}
  const body=renderProductReport(data)
  const path='.design-loop/reports/product-'+hash(body)+'.html'
  const written=options.write?publish(root,path,body):false
  return {engine:baseline.engine,digest,ok:investigation==='complete'&&review.state==='verified',
    investigation,coverage:ledger.coverage,survey:survey.counts,review,runtime:'not-assessed',gaps,
    remaining:survey.remaining,report:options.write?path:null,written}
}
