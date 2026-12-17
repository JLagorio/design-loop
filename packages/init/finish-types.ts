import type {Baseline} from './types.js'
export type ProductArea = {
  id:string, key:string, page:string, path:string
  state:'pending'|'invalid'|'stale'|'unresolved'|'source-checked'
  files:number, components:number, findings:number, reason?:string
  task?:string, behavior?:string, consequence?:string, risk?:string, sources:string[]
  test?:string, assertion?:string, gap?:string, unknown?:string, next?:string
}
export type ProductReport = {
  engine:string, digest:string, product:string
  partner?:ReturnType<typeof import('../partner/index.js').partnerSummary>
  baseline:Baseline
  areas:ProductArea[]
  review:{id:string,state:string,files:number,areas:number,roles:{role:string,state:string}[]}
  survey:{total:number,pending:number,invalid:number,stale:number,unresolved:number,'source-checked':number}
  learning:{patterns:number,recurrent:number,conflicts:number,active:number}
  investigation:'complete'|'partial'|'unsupported'
  gaps:string[]
}
