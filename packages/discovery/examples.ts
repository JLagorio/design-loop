// Preserve stories in the source graph. Exclude illustrative consumers from
// production reuse, architecture, and missing-story denominators.
export const example = /(?:^|\/)(?:__tests__|__fixtures__|__mocks__|tests?|specs?|stories|fixtures?|examples?|mocks?|demos?)(?:\/|$)|\.(?:story|stories|spec|test|demo|generated|d)\.[^./]+(?:$|#)/i

const illustrative=/(?:^|\/)(?:e2e|cypress|__stories__)\/|(?:^|[/.])(?:cy|e2e|tests?|specs?|demos?|story|stories|examples?)\./i

export const illustrativeFile=(file:string)=>example.test(file) || illustrative.test(file)

// Filter before collecting global tokens, scales and reuse candidates. Store only
// the key index here so the scanner can still release text between batches.
export class ProductionFiles extends Map<string,string> {
  constructor(private readonly sources:Map<string,string>,include=(file:string)=>true) {
    super()
    for (const file of sources.keys()) {
      if (illustrativeFile(file) || !include(file)) continue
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
