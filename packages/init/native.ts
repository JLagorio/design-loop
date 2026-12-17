import { inputs } from '../profile/files.js'
import type { NativeCall, WorkflowReport } from './traces.js'

// Strip strings and nested comments before matching attributes. This recognizes
// literal #[tauri::command] functions, never macro expansion or runtime registration.
function rustCode(raw:string) {
  const parts:string[] = []
  let i=0, start=0
  while (i<raw.length) {
    const from=i
    if (raw.startsWith('//',i)) {
      i=raw.indexOf('\n',i)
      if (i<0) i=raw.length
    } else if (raw.startsWith('/*',i)) {
      i+=2
      let depth=1
      while (depth && i<raw.length) {
        if (raw.startsWith('/*',i)) {depth++;i+=2}
        else if (raw.startsWith('*/',i)) {depth--;i+=2}
        else i++
      }
    } else if (raw[i]==='"') {
      let p=i-1
      while (p>=0 && raw[p]==='#') p--
      if (raw[p]==='r') {
        const close='"'+raw.slice(p+1,i)
        const end=raw.indexOf(close,i+1)
        i=end<0 ? raw.length : end+close.length
      } else {
        i++
        while (i<raw.length && raw[i]!=='"') i+=raw[i]==='\\'?2:1
        i++
      }
    } else if (raw[i]==="'" && (raw[i+2]==="'" || raw[i+1]==='\\' && raw[i+3]==="'")) {
      i+=raw[i+1]==='\\'?4:3
    } else {i++;continue}
    parts.push(raw.slice(start,from),raw.slice(from,i).replace(/[^\n]+/g,' '))
    start=i
  }
  return parts.join('')+raw.slice(start)
}

export function linkNativeCommands(root:string,report:WorkflowReport) {
  if (!report.nativeCalls.length) return
  const targets=new Map<string,{file:string,line:number}[]>()
  const commands=new Set(report.nativeCalls.map(call=>call.command))
  const limits=new Set(report.limits)
  const rust=(file:string)=>file.endsWith('.rs') && !/(^|\/)(tests?|examples?|benches|fixtures)\//.test(file)
  for (const {file,data} of inputs(root,limits,rust,rust)) {
    if (!data || data.includes(0)) {limits.add('A native source could not be checked for command declarations.');continue}
    if (!data.includes('command')) continue
    const source=rustCode(data.toString('utf8'))
    const declaration=/^[ \t]*#\s*\[\s*tauri\s*::\s*command\b([^\]]*)\]\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)\s*[(<]/gm
    let line=1,offset=0
    for (const hit of source.matchAll(declaration)) {
      const command=hit[2]
      if (!commands.has(command) || /\brename\s*=/.test(hit[1])) continue
      const fn=hit.index+hit[0].lastIndexOf(command)
      while (offset<fn) if (source[offset++]==='\n') line++
      if (!targets.has(command)) targets.set(command,[])
      targets.get(command)!.push({file,line})
    }
  }
  function bind(call:NativeCall) {call.targets=targets.get(call.command) ?? []}
  report.nativeCalls.forEach(bind)
  for (const trace of report.traces) trace.nativeCalls.forEach(bind)
  report.limits=[...limits].sort()
}
