import type {Finding} from '../design/collect.js'
import {auditDesign} from '../design/index.js'
import {example} from '../discovery/examples.js'
import type {Graph} from '../discovery/index.js'
import type {scan} from '../discovery/source.js'
import {analyzeComponents} from '../frontend/components.js'

export type StorySignal=Omit<Finding,'message'> & {observation:string,question:string,check:string}
type Guidance=[observation:string,question:string,check:string]
const illustrative=/(?:^|\/)(?:e2e|cypress|__stories__)\/|(?:^|[/.])(?:cy|e2e|tests?|specs?|demos?|story|stories|examples?)\./i

export const illustrativeFile=(file:string)=>example.test(file) || illustrative.test(file)

// Filter before collecting global tokens, scales and reuse candidates. Store only
// the key index here so the scanner can still release text between batches.
class ProductionFiles extends Map<string,string> {
  constructor(private readonly sources:Map<string,string>) {
    super()
    for (const file of sources.keys()) {
      if (illustrativeFile(file)) continue
      this.set(file,'')
    }
  }
  override get(file:string) {return this.has(file) ? this.sources.get(file) : undefined}
  override *entries():MapIterator<[string,string]> {
    for (const file of this.keys()) yield [file,this.get(file)!]
  }
  override [Symbol.iterator]() {return this.entries()}
  override *values():MapIterator<string> {
    for (const file of this.keys()) yield this.get(file)!
  }
  override forEach(fn:(text:string,file:string,map:Map<string,string>)=>void,context?:unknown) {
    for (const [file,text] of this) fn.call(context,text,file,this)
  }
}

function design({rule,message}:Finding):Guidance {
  // Only these detector-generated measurements contain neither token names
  // nor paths. Keep the other observations independent of the diagnostic text.
  const measurement=message.split('. ',1)[0]+'.'
  switch (rule) {
    case 'design.clickable': {
      const tag=/<(div|span|li|p|section|article|a)>/.exec(message)?.[1]
      return [`This ${tag ?? 'JSX'} element has a click handler without clear keyboard semantics.`,
        'Should this be a button for an action or a link for navigation?',
        'Tab to the target. Check its accessible name and role, then try Enter and, for a button, Space. Compare with a click.']
    }
    case 'design.tab-order': return ['A positive tabIndex can move this element ahead of earlier controls.',
      'Should keyboard focus follow the reading order here?',
      'Use Tab and Shift+Tab in the story and its containing screen. Compare the sequence with the visible layout.']
    case 'design.focus': return ['A focus rule removes the outline without a clear replacement.',
      'Should this control keep the browser outline or use a custom focus ring?',
      'Tab forward and backward in each supported theme. Check that focus stays visible against adjacent colors.']
    case 'design.heading-order': return [measurement,
      'Should these headings describe peers or a nested section?',
      'Inspect the heading levels in the accessibility tree of the full screen and compare with the isolated story.']
    case 'design.contrast': return [measurement,
      'Which foreground and background pair should this text use?',
      'Measure the painted colors in the story and verify the contrast threshold for the actual text size and weight.']
    case 'design.raw-color': return ['A literal color matches a declared global color token.',
      'Should this color follow the theme token or stay fixed?',
      'Compare the computed color in each supported theme and confirm that the token serves the same purpose.']
    case 'design.duplicate-style': return ['Different selectors repeat the same ordered CSS declarations.',
      'Should these selectors share a style or evolve independently?',
      'Compare both components side by side at narrow and wide widths, including any interactive states.']
    case 'design.spacing-drift':
    case 'design.type-drift':
    case 'design.radius-drift': {
      const choice=rule==='design.spacing-drift' ? 'spacing' : rule==='design.type-drift' ? 'font size' : 'corner radius'
      return [measurement,`Is this ${choice} intentional or should it match the recurring value?`,
        'Preview both values at narrow and wide widths. Compare wrapping, alignment and the surrounding components.']
    }
    default: return review
  }
}

const review:Guidance=['The static scan flagged this source location.',
  'Does the flagged code affect a story or its consumer?',
  'Inspect the cited code and compare the rendered story with the application.']

function discovery(rule:string):Guidance {
  if (rule==='unresolved-import') return ['An import could not be resolved in the scanned files.',
    'Should the story load the same module as the application or use an explicit substitute?',
    'Check the package and path aliases in both builds, then mount the story and inspect module errors.']
  if (rule==='unsupported-css' || rule==='unsupported-script') return [
    `The scanner could not parse this ${rule==='unsupported-css' ? 'stylesheet' : 'script'}.`,
    'Does this file supply styles or behavior the story needs?',
    'Check the project compiler and Storybook configuration. Compare the rendered result in both contexts.']
  return review
}

function reuse(finding:ReturnType<typeof analyzeComponents>['findings'][number]):Guidance {
  // The component detector reports only counts and a closed set of control
  // kinds. Its messages and checks contain no JSX copy, class names or props.
  const {rule,message,action,related}=finding
  const peer=related?.find(site=>site.file!==finding.file) ?? related?.[0]
  const citation=peer && /^[\w./-]+$/.test(peer.file) ? ` Related site at ${peer.file}:${peer.line}.` : ''
  const question=rule==='repeated-jsx' ? 'Should these screens use a shared layout or keep separate structures?' :
    rule==='repeated-control' ? 'Should these controls use one shared component or just the same styles?' :
    rule==='competing-control' ? 'Do these implementations need different behavior or could one shared component cover both?' :
    'Does this control need a local variation or could it use the shared control?'
  return [message+citation,question,action]
}

export function storySignals(root:string,sources:ReturnType<typeof scan>,graph:Graph):StorySignal[] {
  const files=new ProductionFiles(sources.files)
  const bands={error:new Map<string,StorySignal[]>(),warning:new Map<string,StorySignal[]>(),info:new Map<string,StorySignal[]>()}
  function add({rule,severity,file,line}:Finding,[observation,question,check]:Guidance) {
    const groups=bands[severity]
    if (!groups.has(rule)) groups.set(rule,[])
    groups.get(rule)!.push({rule,severity,file,line,observation,question,check})
  }
  for (const f of auditDesign(root,{}, {...sources,files}).findings) add(f,design(f))
  const components=analyzeComponents(files,{
    nodes:graph.nodes.filter(n=>n.kind==='component' && files.has(n.file)),
    edges:graph.edges.filter(e=>e.kind==='renders' && files.has(e.from)),
    resolution:graph.resolution
  })
  for (const f of components.findings) add(f,reuse(f))
  for (const f of graph.findings) if (files.has(f.file)) add(f,discovery(f.rule))

  // Rotate rules within each severity band, retaining every occurrence.
  const result:StorySignal[]=[]
  for (const band of Object.values(bands)) {
    for (let i=0;band.size;i++) for (const [rule,group] of band) {
      result.push(group[i])
      if (i+1===group.length) band.delete(rule)
    }
  }
  return result
}
