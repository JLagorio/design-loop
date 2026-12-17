import type { WorkflowReport } from './traces.js'
import type { RecurrenceReport } from './recurrence.js'
import type { Area } from './breadth.js'
import type { SourceCoverage } from '../discovery/source.js'

export type Category = 'components' | 'styles' | 'architecture' | 'design' | 'discovery'
export type Finding = {
  area?: string
  category: Category
  rule: string
  severity: 'info' | 'warning' | 'error'
  file: string
  line: number
  message: string
  confidence: 'high' | 'medium' | 'low'
  action: string
  related?: Array<{file:string, line:number}>
}
export type Baseline = {
  version: 1
  engine: string
  areas?: Area[]
  workflow?: WorkflowReport
  changes?: RecurrenceReport
  coverageDetail?: SourceCoverage
  digest: string
  sourceDigest: string
  counts: {files:number, components:number, stories:number, tokens:number, findings:number, nodes:number, edges:number}
  stats: Record<'components'|'styles'|'architecture'|'profile',Record<string,number>> & Partial<Record<'system'|'storyPlan',Record<string,number>>>
  stack: string[]
  appRoots: string[]
  backend: Record<string, number>
  storybook: {
    state: string
    configFiles:string[]
    storyFiles:string[]
    unlinkedComponents:string[]
    sourceWithoutIndex:string[]
    freshness: 'unknown'
    verification: 'not-run'
  }
  stages: Array<{ name:string, state:'complete'|'partial'|'pending'|'skipped', detail:string }>
  findings: Finding[]
  limits: string[]
  next: string
}
