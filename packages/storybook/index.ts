import {setupGallery} from './setup.js'
import {posix} from 'node:path'
import {productRoot,policy} from '../core/config.js'
import {scan} from '../discovery/source.js'
import {analyze,type Graph} from '../discovery/index.js'
import {illustrativeFile} from './signals.js'
import {profile} from '../profile/index.js'
import {compile,hash,save,verifyBuild} from './build.js'
import {contracts,fixtureFile,generate,storyId,type Contract} from './fixtures.js'

export type StorybookOptions={
  setup?:boolean,input?:string,requireComplete?:boolean,
  target?:string,stage?:boolean,write?:boolean,compile?:boolean,
  build?:string,ids?:string[],widths?:number[],capture?:string,axe?:boolean
}

export function planStories(files:Map<string,string>,graph:Pick<Graph,'nodes'|'edges'>,project:ReturnType<typeof profile>) {
  const nodes=new Map(graph.nodes.map(node=>[node.id,node]))
  const consumers=new Map<string,Set<string>>()
  const covered=new Map<string,{file:string,name:string}[]>()
  for (const edge of graph.edges) {
    if (edge.kind==='renders' && !illustrativeFile(edge.from)) {
      if (!consumers.has(edge.to)) consumers.set(edge.to,new Set())
      consumers.get(edge.to)!.add(edge.from)
    }
    if (edge.kind==='covers') {
      const story=nodes.get(edge.from)
      if (story?.kind!=='story') continue
      if (!covered.has(edge.to)) covered.set(edge.to,[])
      covered.get(edge.to)!.push({file:story.file,name:story.label})
    }
  }
  const rows=[]
  let last='', types=new Map<string,Contract>()
  for (const component of graph.nodes) {
    const {file,id,label:name,line}=component
    // CSF can point directly to a non-JSX renderer, including lowercase HTML functions.
    if (illustrativeFile(file) || (component.kind!=='component' && !(component.kind==='export' && covered.has(id)))) continue
    if (file!==last) {
      last=file
      types=contracts(file,files.get(file)!)
    }
    const contract=types.get(name)
    const existing=covered.get(id) ?? []
    const users=[...consumers.get(id) ?? []].sort()
    const proposed=contract?.states.map(state=>state.name) ?? []
    const matched=new Set(existing.map(s=>s.name.toLowerCase()))
    const missing=proposed.filter(key=>!matched.has(key.toLowerCase()))
    const blockers=contract?.blockers.slice() ?? ['No supported direct function export']
    const output=fixtureFile(file,name)
    if (!project.stack.includes('React')) blockers.push('Confirm the React renderer in the owning package first.')
    if (files.has(output)) blockers.push('Existing generated file. Review changes manually.')
    if (!/^[A-Za-z0-9_-][A-Za-z0-9_.-]*\.[cm]?[jt]sx?$/.test(posix.basename(file))) blockers.push('Unsupported sibling import')
    // Extensionless sibling imports cannot safely choose between two homonyms.
    const stem=file.replace(/\.[^.]+$/,'')
    if (['.js','.jsx','.ts','.tsx','.mjs','.mts','.cjs','.cts'].some(ext=>file!==stem+ext && files.has(stem+ext)))
      blockers.push('Ambiguous component module')
    rows.push({target:file+'#'+name,file,line,name,consumers:users,existing,missing,
      blockers:[...new Set(blockers)],output,interaction:contract?.control ?? 'mount-only'})
  }
  const plan=rows.sort((a,b)=> Number(!!a.existing.length)-Number(!!b.existing.length) ||
    b.consumers.length-a.consumers.length || b.missing.length-a.missing.length || (a.target<b.target?-1:a.target>b.target?1:0))
  const counts={...project.stats,components:plan.length,ready:plan.filter(row=>row.missing.length && !row.blockers.length).length}
  return {counts,plan}
}

function validate(opts:StorybookOptions) {
  if (!opts.setup && (opts.input!==undefined || opts.requireComplete))
    throw Error('Use --setup for a Storybook coverage matrix or completion check.')
  if (opts.setup && (opts.target!==undefined || opts.stage || opts.ids || opts.build!==undefined ||
    (opts.write && (opts.compile || opts.requireComplete || opts.input!==undefined))))
    throw Error('Storybook setup covers the whole gallery. Create a draft with --write alone. Use --compile for a fresh build.')

  const writing=opts.stage || opts.write
  const verifying=opts.build!==undefined || opts.compile
  if ((opts.stage && opts.write) || (writing && verifying) || (opts.compile && opts.build!==undefined))
    throw Error('Choose exactly one of --stage, --write, --build or --compile.')
  if (writing && !opts.target && !opts.setup) throw Error('Select a single component with --target file#Name.')
  if (!verifying && (opts.ids || opts.widths || opts.capture || opts.axe)) throw Error('Browser options require --compile or --build.')
  if (verifying && opts.ids && opts.target) throw Error('Use --target for a generated story or --ids for an existing selection.')
  if (opts.ids && (!opts.ids.length || opts.ids.some(id=>!/^[A-Za-z0-9_.-]+$/.test(id)) || new Set(opts.ids).size!==opts.ids.length)) throw Error('Expected distinct Storybook IDs.')
  if (opts.widths && (!opts.widths.length || new Set(opts.widths).size!==opts.widths.length ||
    opts.widths.some(w=>!Number.isInteger(w) || w<1 || w>8192))) throw Error('Select distinct valid viewport widths.')
}

export async function storybook(input:string,opts:StorybookOptions={}) {
  validate(opts)
  const root=productRoot(input)
  const settings=policy(root)
  const sources=scan(root,settings)
  const graph=analyze(root,settings,sources)
  const project=profile(root,graph)
  const version=hash(JSON.stringify([sources.sourceDigest,project.digest]))
  const {counts,plan:all}=planStories(sources.files,graph,project)
  const selected=opts.target ? all.find(x=>x.target===opts.target) : undefined
  if (opts.target!==undefined && !selected) throw Error('Choose an exact target from the Storybook plan.')
  const base={version:1,revision:version,sourceDigest:sources.sourceDigest,verification:'not-run',
    limits:[...new Set([...graph.limits,...project.limits,
      'State gaps compare static export names. Inspect custom labels, decorators and providers before writing.',
      'Generated React fixtures assume Storybook 9+ with storybook/test. No application parity or independent sign-off.'])],
    inventory:project.storybook,counts,
    plan:selected?[selected]:all}
  function checkRevision() {
    if (scan(root,settings).sourceDigest!==sources.sourceDigest || profile(root,{nodes:[],edges:[]}).digest!==project.digest)
      throw Error('Sources changed. Refresh the Storybook plan before continuing.')
  }
  if (opts.setup) {
    const result=await setupGallery(root,opts,sources,graph,project,all,checkRevision)
    return {...result,...base,verification:result.verification}
  }
  if (selected && (opts.stage || opts.write)) {
    if (selected.blockers.length || !selected.missing.length)
      return {...base,ok:false,state:'needs-review',reason:selected.blockers[0] ?? 'No uncovered static states'}
    const {file,name,output}=selected
    const contract=contracts(file,sources.files.get(file)!).get(name)!
    const states=contract.states.filter(s=>selected.missing.includes(s.name))
    const body=generate(file,name,contract,states)
    checkRevision()
    const saved=await save(root,output,body,!!opts.stage)
    return {...base,ok:true,state:opts.stage?'staged':'written',
      saved:{...saved,destination:output,sha256:hash(body),states:states.map(s=>s.name)},
      next:opts.stage?'Review the draft, then use the same target with --write.':
        'Confirm renderer, providers, synthetic boundaries and story globs. For a trusted build, use --compile with this target.'}
  }
  if (opts.compile || opts.build!==undefined) {
    const generated=selected?.existing.filter(s=>s.file===selected.output)
    if (selected && !generated?.length) throw Error('Write the generated stories first or select existing stories with --ids.')
    const ids=selected ? generated!.map(s=>storyId(selected.target)+'--'+s.name.replace(/([a-z0-9])([A-Z])/g,'$1-$2').toLowerCase()) : opts.ids
    if (opts.compile && !project.storybook.configFiles.some(f=>/^\.storybook\/main\.[mc]?[jt]s$/.test(f)))
      throw Error('Use a trusted package root containing .storybook/main and a local Storybook installation.')
    checkRevision()
    const buildRun=opts.compile ? await compile(root) : undefined
    if (buildRun && buildRun.code!==0) return {...base,ok:false,state:'build-failed',buildRun,
      reason:'The approved build failed or timed out. No prior index was used. Check configuration in the trusted project.'}
    const build=buildRun?.build ?? opts.build!
    checkRevision()
    const verification=await verifyBuild(root,{build,ids,widths:opts.widths??settings.browser.widths,
      axe:opts.axe??settings.browser.axe,capture:opts.capture,timeoutMs:settings.browser.timeoutMs},selected?.output)
    checkRevision()
    return {...base,ok:verification.ok,state:verification.ok?'played':'incomplete',build,buildRun,
      freshness:buildRun?'built-this-run':'unknown',verification}
  }
  return {...base,ok:true,state:'planned'}
}
