import { example } from './examples.js'
import { sourceArea } from './source.js'

type Signal = {file:string, rule:string, severity:'error'|'warning'|'info'}
const severity = {error:0, warning:1, info:2}

// Compact at twice the public limit. Sorting each batch instead of the entire
// stream bounds temporary storage and avoids a full sort on every new finding.
export function boundedFindings<T extends Signal>(cap:number, limits:Set<string>, warning:string) {
  let pending:T[] = []
  function compact() {
    if (pending.length <= cap) return
    limits.add(warning)
    const ranked = pending.map((item,index)=>({
      item,index,area:sourceArea(item.file),turn:0,
      band:(example.test(item.file) ? 2 : 0) + (item.severity === 'error' ? 0 : 1)
    }))
    type Entry = typeof ranked[number]
    ranked.sort((a,b)=>severity[a.item.severity]-severity[b.item.severity])
    // Stable passes rotate rules within each file, files within each area,
    // and finally areas. Production precedes examples and errors retain priority.
    function rotate(key:(entry:Entry)=>string) {
      const turns = new Map<string,number>()
      for (const row of ranked) {
        const id = key(row)
        row.turn = turns.get(id) ?? 0
        turns.set(id,row.turn+1)
      }
      ranked.sort((a,b)=>a.band-b.band || a.turn-b.turn || severity[a.item.severity]-severity[b.item.severity])
    }
    rotate(({item})=>item.file+'\0'+item.rule)
    rotate(({item})=>item.file)
    rotate(({area})=>area)
    pending = ranked.slice(0,cap).sort((a,b)=>a.index-b.index).map(row=>row.item)
  }
  return {
    add(item:T) {
      pending.push(item)
      if (pending.length >= 2*cap) compact()
    },
    finish() {
      compact()
      return pending
    }
  }
}
