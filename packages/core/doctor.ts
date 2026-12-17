import { accessSync, closeSync, constants, fstatSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync,
  readSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, relative, sep } from 'node:path'
import pkg from '../../package.json' with {type:'json'}
import { policy, productRoot } from './config.js'
import { scanProduct } from './index.js'
import { scan } from '../discovery/source.js'
import { initialize, initStatus } from '../init/index.js'
import { history, save } from '../store/index.js'

type Check = {id:string,state:'pass'|'limited'|'blocked',detail:string}
type Counts = {eligible:number,scanned:number,skipped:number,batches:number}
type SelfTest = {state:'not-run'|'passed'|'blocked',passed:string[],issue?:string}
const stat = (path:string)=>lstatSync(path,{throwIfNoEntry:false})
function outside(root:string,path:string) {
  const from=relative(root,path)
  return from==='..' || from.startsWith('..'+sep) || isAbsolute(from)
}

// Read the SQLite header as ordinary bytes. Opening an application database
// through SQLite can involve its journal or shared memory, even on a reader.
function checkState(file:string) {
  const info=stat(file)
  for (const suffix of ['-journal','-wal','-shm','.tmp']) {
    const sidecar=stat(file+suffix)
    if (sidecar && (!info || !sidecar.isFile() || sidecar.nlink!==1)) throw Error()
  }
  if (!info) return false
  if (!info.isFile() || info.nlink!==1) throw Error()
  const fd=openSync(file,constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    const opened=fstatSync(fd)
    const header=Buffer.alloc(100)
    if (!opened.isFile() || opened.nlink!==1 || opened.ino!==info.ino || opened.dev!==info.dev ||
      readSync(fd,header,0,100,0)!==100 || header.toString('latin1',0,16)!=='SQLite format 3\0' ||
      header.readUInt32BE(68)!==0x444c4f50 || header.readUInt32BE(60)!==1) throw Error()
  } finally { closeSync(fd) }
  return true
}

function storage(root:string) {
  const dir=join(root,'.design-loop')
  for (const folder of ['','cache','reports','reports/current','areas','intelligence','audits','design-system',
    'storybook','reviews','decisions','knowledge','backlog']) {
    const info=stat(join(dir,folder))
    if (info && !info.isDirectory()) throw Error()
  }
  for (const name of ['.gitignore','cache/.gitignore','reports/baseline.html','audits/coverage.json',
    ...['PRODUCT','DESIGN','ARCHITECTURE','DOMAIN','WORKFLOWS','NAVIGATION'].flatMap(n=>[n+'.md','reports/current/'+n+'.md'])]) {
    const info=stat(join(dir,name))
    if (info && (!info.isFile() || info.nlink!==1)) throw Error()
  }
  if (!checkState(join(dir,'state.sqlite'))) checkState(join(dir,'cache','analysis.sqlite'))
  return stat(dir) ? dir : root
}

// Check package markers only. Never resolve an entry point or load a module
// from the checkout, including when a package declares third-party hooks.
function marker(root:string,name:string) {
  try {
    const modules=join(root,'node_modules')
    if (!stat(modules)?.isDirectory()) return false
    const folder=realpathSync(join(modules,name))
    return !outside(modules,folder) && stat(join(folder,'package.json'))?.isFile()===true
  } catch {return false}
}

const operation='src/operations.ts'
const screen='src/pages/Checkout.tsx'
const testFile='src/pages/Checkout.test.ts'
const button='src/ui/Button.tsx'
const note='.design-loop/PRODUCT.md'
const submit=(verb:string)=>"export function submit(){return fetch('/demo',{method:'"+verb+"'})}"

async function exercise(home:string):Promise<SelfTest> {
  const passed:string[]=[]
  let phase='temporary folder',root=''
  function expect(ok:unknown) {
    if (!ok) throw Error()
    passed.push(phase)
  }
  try {
    const temp=tmpdir()
    const base=isAbsolute(temp) ? realpathSync(temp) : undefined
    if (!base || !outside(home,base)) {
      return {state:'blocked',passed,issue:'Choose an absolute temporary directory outside the target checkout.'}
    }
    root=mkdtempSync(join(base,'design-loop-check-'))
    try {
      phase='synthetic inputs'
      const put=(file:string,body:string)=>{
        mkdirSync(dirname(join(root,file)),{recursive:true})
        writeFileSync(join(root,file),body)
      }
      put('tsconfig.json',JSON.stringify({compilerOptions:{baseUrl:'.',paths:{'@/*':['src/*']}}}))
      put('.design-loop/config.toml','version=1\n[analysis]\nmaxFiles=1\n')
      put(note,'Owner note')
      put(screen,`import { Button } from '@/ui/Button'
import { submit } from '@/operations'
export function Checkout(){
  function confirm(){return submit()}
  return <Button onClick={confirm}>Confirm</Button>
}`)
      put(button,'export const Button = props => <button {...props}/>')
      put('src/ui/Button.stories.tsx',`import { Button } from './Button'
export default {component:Button}
export const Ready={}
export const Disabled={args:{disabled:true}}`)
      put(operation,submit('POST'))
      put(testFile,"import {Checkout} from './Checkout'; test('entry',()=>expect(Checkout).toBeDefined())")

      phase='read-only audit'
      const state=join(root,'.design-loop/state.sqlite')
      const legacy=join(root,'.design-loop/cache/analysis.sqlite')
      const audit=await initialize(root,true)
      expect(!audit.saved && !stat(state) && !stat(dirname(legacy)) && audit.coverageDetail.batches?.length===5)

      phase='legacy upgrade'
      // Seed an older graph in the previous layout. This tests migration of
      // history and owner documents without bundling a previous executable.
      await save(root,{...scanProduct(root),engine:'0.4.0',resolution:undefined})
      renameSync(state,legacy)
      const first=await initialize(root)
      const runs=(await history(root)).runs
      expect(stat(legacy) && stat(state) && runs.length===2 && runs[1].engine==='0.4.0' &&
        runs[0].engine===pkg.version && readFileSync(join(root,note),'utf8')==='Owner note')

      phase='cold index'
      expect(first.digest===audit.digest && first.indexing.parsed===5 && first.saved &&
        stat(join(root,first.saved.report))?.isFile() && (await initStatus(root)).state==='current')
      phase='alias and shared UI'
      const trace=first.workflow.traces.find(item=>item.file===screen)
      expect(trace?.components.some(item=>item.file===button && item.shared) &&
        trace.writes.some(item=>item.file===operation && item.kind==='HTTP POST') &&
        trace.tests.some(item=>item.file===testFile))
      phase='static stories'
      expect(first.storybook.state==='source-only' && first.storybook.verification==='not-run' &&
        first.stats.profile.sourceStories===2 && first.stats.profile.linkedComponents===1)

      phase='warm index'
      const again=await initialize(root)
      expect(again.saved?.reused && again.digest===first.digest && again.indexing.reused===5 &&
        !again.indexing.parsed && (await history(root)).runs.length===2)
      phase='edit and affected tests'
      put(operation,submit('PUT'))
      const stale=await initStatus(root)
      const changed=await initialize(root)
      expect(stale.state==='stale' && changed.digest!==first.digest && changed.indexing.reused===4 &&
        changed.delta.edited.includes(operation) && changed.delta.affected.includes(screen) &&
        changed.delta.tests.includes(testFile) && changed.workflow.traces.some(item=>item.file===screen &&
          item.writes.some(write=>write.kind==='HTTP PUT')))
      phase='partial coverage'
      put('src/unparsed.ts','export const broken =')
      put('src/binary.ts','x\0x')
      const partial=await initialize(root,true)
      expect(partial.coverage==='partial' && partial.coverageDetail.skippedFiles===1 &&
        partial.findings.some(item=>item.rule==='unsupported-script') && (await history(root)).runs.length===3)
    } finally {
      try {rmSync(root,{recursive:true,force:true})}
      catch (err) {phase='temporary folder cleanup';throw err}
    }
    return {state:'passed',passed}
  } catch {return {state:'blocked',passed,issue:'Self-test failed during '+phase+'.'}}
}

export async function doctor(root:string,options:{selfTest?:boolean}={}) {
  const checks:Check[]=[]
  const check=(id:string,state:Check['state'],detail:string)=>checks.push({id,state,detail})
  let sources:Counts|null=null
  let selfTest:SelfTest={state:'not-run',passed:[]}
  const [major,minor]=process.versions.node.split('.').map(Number)
  const supported=major===22 && minor>=18 || major===24 && minor>=11 || major>24
  check('node',supported?'pass':'blocked','Node '+process.versions.node+'. Required range '+pkg.engines.node+'.')
  try {
    const {DatabaseSync,backup}=await import('node:sqlite')
    const db=new DatabaseSync(':memory:')
    try {
      db.exec('PRAGMA temp_store=MEMORY; BEGIN; CREATE TABLE probe(n INTEGER); INSERT INTO probe VALUES(1); COMMIT;')
      if (db.prepare('SELECT n FROM probe').get()?.n!==1 || typeof backup!=='function') throw Error()
      check('sqlite','pass','Built-in SQLite committed an in-memory transaction. Backup API available.')
    } finally {db.close()}
  } catch {check('sqlite','blocked','Use a supported Node runtime with built-in SQLite and backup enabled.')}
  let home:string|undefined
  let problem='Choose an existing canonical project folder without links.'
  try {
    const target=productRoot(root)
    problem='Review .design-loop/config.toml and ensure the configuration folder and file are local and unlinked.'
    const settings=policy(target)
    problem='Inspect .design-loop output paths, database sidecars and the SQLite header. Preserve existing data.'
    const destination=storage(target)
    home=target
    check('workspace','pass','Canonical root, valid configuration and local output paths. No target writes attempted.')
    try {
      accessSync(destination,constants.W_OK)
      check('write-access','pass','The output directory or its parent reports write access.')
    } catch {check('write-access','limited','Persistent init may need write access. A read-only audit is available.')}
    try {
      const {coverage:c,limits}=scan(target,settings)
      sources={eligible:c.eligibleFiles,scanned:c.scannedFiles,skipped:c.skippedFiles,batches:c.batches?.length ?? 0}
      if (c.skippedFiles || !c.enumerationComplete || limits.length)
        check('sources','limited','Some sources could not be checked. Inspect the coverage inventory during init.')
      else if (!c.scannedFiles) check('sources','limited','No supported sources found. Check the project root and exclusions.')
      else check('sources','pass','Eligible files were readable. Syntax and UI coverage require an audit.')
    } catch {check('sources','blocked','Source discovery failed. Verify read access and retry on a stable checkout.')}
    for (const [id,...names] of [['playwright','playwright','playwright-core'],['axe-core','axe-core'],
      ['pngjs','pngjs'],['storybook','storybook']]) {
      const present=names.some(name=>marker(target,name))
      check(id,present?'pass':'limited',present?'Local package marker found. Execution unverified.':
        'Optional package marker absent at the project root. Checked '+names.join(' or ')+'.')
    }
  } catch {check('workspace','blocked',problem)}
  if (options.selfTest) {
    selfTest=home && !checks.some(c=>c.state==='blocked') ? await exercise(home) :
      {state:'blocked',passed:[],issue:'Resolve blocking readiness checks before running the self-test.'}
    check('self-test',selfTest.state==='passed'?'pass':'blocked',selfTest.issue ?? 'Synthetic static checks passed in a disposable workspace.')
  }
  return {version:1,engine:pkg.version,ok:!checks.some(c=>c.state==='blocked'),checks,sources,selfTest,rendered:'not-run' as const}
}
