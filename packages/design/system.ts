import type {Snapshot} from '../core/index.js'
import {example} from '../discovery/examples.js'
import type {Site} from './collect.js'
import {systemTokens} from './system-tokens.js'
import {systemComponents} from './system-components.js'

type Recommendation = {kind:string,count:number,site:Site,observation:string,check:string}
const production=(file:string)=> !example.test(file) && !/(?:^|\/)e2e\/|\.(?:cy|e2e)\.[^/]+$/i.test(file)
const point=({file,line}:Site)=>({file,line})
const componentLabel=(name:string)=>/^[A-Za-z][A-Za-z0-9_$]*$/.test(name) ? name : 'This component'
const tick=String.fromCharCode(96)
const code=(value:string)=>tick+value.replace(/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g,' ')
  .replaceAll(tick,'ˋ').replaceAll('<','‹').replaceAll('>','›')+tick
const cite=({file,line}:Site)=>code(file+':'+line)

/** Deterministic source evidence. Never loads an application, CSS plugin or design library. */
export function extractSystem(files:Map<string,string>,snapshot:Snapshot) {
  const tokenPass=systemTokens()
  const componentPass=systemComponents(files,snapshot,tokenPass,production)
  const unsupported:string[]=[]
  const limits=new Set<string>()
  let examples=0
  for (const [file,body] of files) {
    if (!production(file)) {examples++;continue}
    if (/\.css$/i.test(file)) tokenPass.css(file,body)
    else if (/\.[mc]?[jt]sx?$/i.test(file)) componentPass.script(file,body)
    else unsupported.push(file)
  }
  const design=tokenPass.finish(), ui=componentPass.finish()
  const {components,styleGroups,scripts}=ui
  const {tokens,aliases,cycles,unresolved,tailwind,css}=design
  if (unsupported.length) limits.add('Some files need a template or stylesheet adapter.')
  if (css.errors.length || scripts.errors.length) limits.add('Some scripts, stylesheets or embedded styles could not be parsed.')
  if (scripts.dynamicClasses) limits.add('Class expressions may select different styles at runtime. Only literal fragments were inspected.')
  if (tokens.some(t=>t.definitions.length>1)) limits.add('Repeated token names require cascade and theme checks.')
  if (tailwind.ambiguous) limits.add('Some utilities matched more than one theme namespace.')
  if (!scripts.scripts && !css.stylesheets) limits.add('No supported production design inputs were parsed.')
  const shared=components.filter(c=>c.shared).sort((a,b)=>b.consumers.length-a.consumers.length)
  const typed=components.filter(c=>c.variants.length)
  const variants=typed.reduce((sum,c)=>sum+c.variants.reduce((n,v)=>n+v.options.length,0),0)
  const sharedStyles=styleGroups.filter(g=>g.files>=2).length
  const bespokeStyles=styleGroups.filter(g=>g.sites.length===1).length
  const recommendations:Recommendation[]=[]
  function suggest(kind:string,count:number,site:Site|undefined,observation:string,check:string) {
    if (site && count) recommendations.push({kind,count,site:point(site),observation,check})
  }
  if (cycles.length) {
    const first=cycles[0]
    suggest('token-cycle',cycles.length,tokens.find(t=>t.name===first[0])?.definitions[0],
      'Possible circular token groups, including '+first.slice(0,3).join(', ')+(first.length>3?' and others.':'.'),
      'Inspect the aliases and fallbacks under the same theme. Verify resolved properties in a rendered consumer.')
  }
  const required=unresolved.filter(r=>!r.hasFallback && !r.inFallback)
  const optional=unresolved.filter(r=>r.hasFallback || r.inFallback)
  if (required.length) suggest('unresolved-token',required.length,required[0],
    'References with no local declaration or fallback, including '+required[0].name+'.',
    'Check external styles and theme injection before changing these consumers.')
  if (optional.length) suggest('fallback-token',optional.length,optional[0],
    'Undeclared references in expressions with fallbacks, including '+optional[0].name+'.',
    'Confirm which fallback is active in each theme and whether the missing variable is intentional.')
  suggest('palette-reset',tailwind.resetCandidates.length,tailwind.resetCandidates[0],
    'Stock color utility candidates after a theme palette reset.',
    'Inspect compiled utilities and computed styles for this workspace. Confirm an equivalent design token exists before replacing the class.')
  const unlinked=shared.filter(c=>c.consumers.length && !c.stories.length && (c.variants.length || c.interactions.length))
  if (unlinked.length) {
    const sample=unlinked[0]
    suggest('shared-story',unlinked.length,sample,
      'Shared components with event bindings or variants and no linked story. '+componentLabel(sample.name)+' has '+sample.consumers.length+' consumer files.',
      'Find the owning gallery, then exercise the normal, pending, failed and keyboard paths supported by this component.')
  }
  const missing=shared.flatMap(c=>c.variants.flatMap(v=>v.options.filter(option=>!v.observed.some(o=>o.value===option)).map(option=>({c,v,option}))))
  if (missing.length) {
    const {c,v,option}=missing[0]
    suggest('variant-check',missing.length,c,'Declared design choices without a matched static consumer, including '+componentLabel(c.name)+' '+v.name+' '+option+'.',
      'Check dynamic values, spread props and downstream consumers before deciding to document or retire a choice.')
  }
  if (sharedStyles) suggest('shared-styles',sharedStyles,styleGroups[0].sites[0],
    'Literal class combinations repeated across files. The most widespread occurs in '+styleGroups[0].files+' files.',
    'Compare the owning components, interaction states and responsive behavior. Consolidate only when the same contract is intended.')
  return {
    version:1,engine:snapshot.engine,sourceDigest:snapshot.sourceDigest,verification:'not-run' as const,
    stats:{tokens:tokens.length,aliases:aliases.length,cycles:cycles.length,unresolved:unresolved.length,
      components:components.length,sharedComponents:shared.length,variants,
      interactions:components.reduce((n,c)=>n+c.interactions.length,0),utilities:tailwind.utilities,
      sharedStyles,bespokeStyles,recommendations:recommendations.length},
    coverage:{indexed:files.size,examples,unsupported:unsupported.sort()},
    ...design,...ui,recommendations,limits:[...limits].sort()
  }
}

export type DesignSystem=ReturnType<typeof extractSystem>

export function systemMarkdown(system:DesignSystem):string {
  const {stats:s,tailwind:t}=system
  const choices=system.components.filter(c=>c.variants.length).sort((a,b)=>b.consumers.length-a.consumers.length)
  const popular=system.tokens.filter(t=>t.uses.length).sort((a,b)=>b.uses.length-a.uses.length)
  const lines=[
    '## Design system contracts',
    '',
    s.tokens+' distinct token names · '+s.aliases+' alias references · '+s.sharedComponents+' shared component candidates · '+s.variants+' declared choices · '+s.interactions+' event bindings',
    '',
    'The scanner found '+s.sharedStyles+' literal class combinations in multiple files and '+s.bespokeStyles+' at a single site. Repetition alone does not establish a shared purpose.',
    '',
    'Open the [complete catalog](design-system/catalog.json) for declarations, consumer locations, defaults, testable variants and coverage gaps. These are static leads. Verify the cascade and behavior in a running preview.'
  ]
  if (t.utilities) lines.push('',t.mapped+' of '+t.utilities+' utility candidates match one local theme declaration. '+t.arbitrary+' use arbitrary values. The compiled utility set remains unverified.')
  if (popular.length) lines.push('','### Most referenced tokens','',...popular.slice(0,5).map(t=>
    '- '+code(t.name)+' · '+t.uses.length+' references · declared at '+cite(t.definitions[0])+' · used at '+cite(t.uses[0])))
  if (choices.length) lines.push('','### Component choices by consumer count','',...choices.slice(0,5).map(c=>
    '- '+code(c.name)+' in '+cite(c)+' · '+c.consumers.length+' consumer files. '+c.variants.map(v=>
      code(v.name)+' offers '+v.options.slice(0,6).map(code).join(', ')+(v.options.length>6?' and '+(v.options.length-6)+' more':'')+
      (v.default?' with '+code(v.default)+' as the default':'')+'. '+v.observed.length+' of '+v.options.length+' choices have static matches.').join(' ')))
  if (system.recommendations.length) lines.push('','### Checks to prioritize','',...system.recommendations.map(r=>
    '- **'+r.count+'** · '+r.observation+' '+cite(r.site)+' '+r.check))
  if (system.limits.length) lines.push('',...system.limits)
  return lines.join('\n')+'\n'
}
