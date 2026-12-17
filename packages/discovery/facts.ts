import { parse as parseCss } from 'postcss'
import { isHtmlShell } from './source.js'
import { inspectScript } from './syntax.js'

// Local facts must not depend on other files, alias configuration or package
// metadata. The linker handles those inputs afresh, even for a cached module.
function inspectStyle(source:string) {
  const sheet = parseCss(source, {from:undefined, map:false})
  const imports:{path:string,line:number,url:boolean}[] = []
  const tokens:{name:string,line:number}[] = []
  const uses = new Set<string>()
  let unsupported = false
  sheet.walkAtRules(/^import$/i, rule => {
    const quoted = /^(?:url\(\s*)?(['"])([^'"]+)\1/i.exec(rule.params)
    const path = quoted?.[2] ?? /^url\(\s*([^\s'")]+)\s*\)/i.exec(rule.params)?.[1]
    if (!path) { unsupported=true; return }
    if (/^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(path)) return
    imports.push({path,line:rule.source?.start?.line ?? 1,url:/^url\(/i.test(rule.params)})
  })
  sheet.walkDecls(decl => {
    if (decl.prop.startsWith('--')) tokens.push({name:decl.prop,line:decl.source?.start?.line ?? 1})
    // Quoted content and URL payloads may contain literal "var(...)" text.
    if (/["']|url\(/i.test(decl.value)) return
    for (const match of decl.value.matchAll(/\bvar\(\s*(--[\w-]{1,96})\s*[,)]/g)) uses.add(match[1])
  })
  return {imports,tokens,uses:[...uses],unsupported}
}

export function extract(file:string,source:string) {
  if (isHtmlShell(file,source)) return {type:'shell'} as const
  if (/\.s?css$/i.test(file)) {
    try { return {type:'style',...inspectStyle(source)} as const }
    catch { return {type:'unsupported-css'} as const }
  }
  if (!/\.[mc]?[jt]sx?$/i.test(file)) return {type:'markup'} as const
  try {
    const facts = inspectScript(file,source)
    return {type:'script',...facts,exports:[...facts.exports],renders:[...facts.renders]} as const
  } catch { return {type:'unsupported-script'} as const }
}

export type FileFacts = ReturnType<typeof extract>
