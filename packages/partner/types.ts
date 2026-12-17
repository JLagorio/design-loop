export type Site = {file:string,line:number}
export type Question = {id:string, prompt:string, why:string, evidence:Site[], priority:number}
export type Trait = 'context'|'recovery'|'speed'|'clarity'|'confirmation'|'accessibility'
export type Option = {id:string,title:string,benefits:Trait[],costs:Trait[],steps:string[],risk:string}
export type Opportunity = {related?:string,id:string,workflow:string,title:string,hypothesis:string,metric:string,score:number,reason:string,evidence:Site[],traits:Trait[],options:Option[]}
export type Event =
 | {kind:'forecast',opportunity:string,workflow:string,choices:string[],baseline:string,recommended:string,support:string[],subject:string}
 | {kind:'selection',target:string,choice:string,reason:string,evidence:Site[]}
 | {kind:'proposal',item:Omit<Opportunity,'id'|'evidence'>,evidence:Site[]}
 | {kind:'answer',question:string,answer:string,source:'owner'|'research'|'assumption',evidence:Site[]}
 | {kind:'decision',workflow:string,trait:Trait,direction:'prefer'|'avoid',when:Trait[],reason:string,evidence:Site[]}
 | {kind:'revoke',target:string,reason:string}
 | {kind:'outcome',target:string,metric:string,before:number,after:number,better:'lower'|'higher',guardrails:boolean,evidence:Site[]}
 | {kind:'review',subject:string,role:'product'|'research'|'design'|'engineering',reviewer:string,verdict:'pass'|'challenge',critique:string,counterexample:string,evidence:Site[]}
 | {kind:'disposition',opportunity:string,state:'investigate'|'planned'|'deferred'|'done',reason:string}
export type Entry = {at?:string,id:string,event:Event,revision:string,current:boolean}
