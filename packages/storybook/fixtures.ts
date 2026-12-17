import type {Node} from '@babel/types'
import {parseSource,walk} from '../discovery/source.js'
import {createHash} from 'node:crypto'
import {posix} from 'node:path'

// Story code is composed entirely from known syntax, synthetic values, simple
// identifiers and a quoted sibling import. Never execute source to infer props.
type Fixture = string|boolean|number|null
type Story = {name:string, args:Record<string,Fixture>}
export type Contract = {
  imported:string, defaults:Record<string,Fixture>, states:Story[], blockers:string[],
  control?:'button'|'switch'|'checkbox'
}
type Parameters = Extract<Node,{type:'FunctionDeclaration'|'FunctionExpression'|'ArrowFunctionExpression'}>
const entry = (node?:Node|null) => node?.type==='Identifier' ? node.name : ''
const safe = (key:string)=>/^[A-Za-z][A-Za-z0-9_]*$/.test(key) && !/^(?:constructor|prototype)$/.test(key)
const titleCase = (key:string) => key[0].toUpperCase()+key.slice(1)
const typed = (node?:Node|null)=>node && 'typeAnnotation' in node &&
  node.typeAnnotation?.type==='TSTypeAnnotation' ? node.typeAnnotation.typeAnnotation : undefined
const textProps=/^(?:children|label|text|title|description|placeholder|ariaLabel|name)$/i
const stateProps=/^(?:disabled|loading|isLoading|pending|isPending|busy|isBusy|checked|selected|invalid|error|expanded|active|open|readOnly|required|fullWidth|isDisabled|isSelected|isOpen|isChecked|hasError|isInvalid)$/
// A callback marker is distinct from every allowed literal. No source text
// or arbitrary string defaults are interpolated in the resulting file.
export function contracts(file:string,source:string):Map<string,Contract> {
  const nodes=parseSource(file,source).program.body
  const types=new Map<string,Node>()
  const functions=new Map<string,Parameters>()
  const publicNames=new Map<string,string>()
  const result=new Map<string,Contract>()
  const defaultName=posix.basename(file).split('.')[0]
  for (const top of nodes) {
    const named=top.type==='ExportNamedDeclaration'
    const main=top.type==='ExportDefaultDeclaration'
    const node=named||main ? top.declaration : top
    if (named && !top.source && top.exportKind!=='type') for (const part of top.specifiers) {
      if (part.type==='ExportSpecifier' && part.exportKind!=='type')
        publicNames.set(entry(part.local),entry(part.exported))
    }
    if (!node) continue
    if (node.type==='TSTypeAliasDeclaration' || node.type==='TSInterfaceDeclaration') types.set(node.id.name,node)
    if (node.type==='FunctionDeclaration' || node.type==='FunctionExpression' || node.type==='ArrowFunctionExpression') {
      const name=('id' in node && entry(node.id)) || defaultName
      functions.set(name,node)
      if (main || named) publicNames.set(name,main?'default':name)
    }
    if (main && node.type==='Identifier') publicNames.set(node.name,'default')
    if (node.type==='VariableDeclaration') for (const d of node.declarations) {
      if (d.id.type!=='Identifier' || !d.init) continue
      const name=d.id.name
      const fn=d.init
      if (named) publicNames.set(name,name)
      if (fn.type==='ArrowFunctionExpression' || fn.type==='FunctionExpression') functions.set(name,fn)
    }
  }
  for (const [name,fn] of functions) {
    if (!/^[A-Z]/.test(name) || !publicNames.has(name)) continue
    const contract:Contract={imported:publicNames.get(name)!,defaults:{},states:[{name:'Ready',args:{}}],blockers:[]}
    result.set(name,contract)
    const {states,defaults,blockers}=contract
    if (!safe(contract.imported) || !safe(name)) blockers.push('Unsupported component export')
    if (fn.async || fn.generator || fn.params.length>1 || fn.typeParameters) blockers.push('Requires a custom component adapter')
    const add = (key:string,value:Fixture,title=titleCase(key))=>states.push({name:title,args:{[key]:value}})
    function prop(key:string,t:Node|undefined,optional:boolean) {
      const block=()=>{if (!optional) blockers.push('Provide a fixture for '+key)}
      if (key==='name' && /Icon$/.test(name)) {block();return}
      if (/^(?:open|isOpen)$/.test(key) && /(?:Dialog|Modal|Popover|Drawer|Overlay|Tooltip|Menu)$/.test(name)) {
        blockers.push('Use a reviewed open state, focus return and overlay provider')
      }
      if (!safe(key) || /(?:dangerous|html|password|private|secret|token|auth|fetch|endpoint|href|src|url|^as$|^ref$|^key$)/i.test(key)) {
        if (!optional) blockers.push('Provide a reviewed boundary fixture')
        return
      }
      if (t?.type==='TSTypeReference' && types.has(entry(t.typeName))) {
        const alias=types.get(entry(t.typeName))!
        if (alias.type==='TSTypeAliasDeclaration') t=alias.typeAnnotation
      }
      if (t?.type==='TSBooleanKeyword') {
        if (!optional || stateProps.test(key)) defaults[key]=false
        if (stateProps.test(key)) add(key,true)
      } else if (t?.type==='TSFunctionType' && t.returnType?.typeAnnotation.type==='TSVoidKeyword' && /^on[A-Z]/.test(key)) {
        defaults[key]=null
      } else if (t?.type==='TSNumberKeyword') {
        if (!optional) defaults[key]=1
        if (/^(?:count|total|length)$/.test(key)) add(key,0,'Zero'+titleCase(key))
      } else if (t?.type==='TSStringKeyword' || (t?.type==='TSTypeReference' && textProps.test(key) &&
          (entry(t.typeName)==='ReactNode' || (t.typeName.type==='TSQualifiedName' && entry(t.typeName.left)==='React' && entry(t.typeName.right)==='ReactNode')))) {
        if (/^(?:error|errorMessage)$/.test(key)) {
          if (!optional) defaults[key]=''
          add(key,'The sample request failed. Try again.')
        } else if (textProps.test(key) || key==='value') {
          if (!optional || textProps.test(key)) defaults[key]='Sample '+name
        } else block()
      } else if (t?.type==='TSUnionType' && /^(?:size|variant|tone|intent|status|kind|type|color|state)$/.test(key)) {
        const values=t.types.map(v=>v.type==='TSLiteralType' && v.literal.type==='StringLiteral' ? v.literal.value : '')
        if (values.length && values.every(v=>/^[a-z][a-z-]{0,23}$/.test(v))) {
          if (!optional) defaults[key]=values[0]
          for (const value of values) add(key,value,titleCase(key)+value.split('-').filter(Boolean).map(titleCase).join(''))
        } else block()
      } else block()
    }
    const seen=new Set<Node>()
    function members(t:Node|undefined) {
      if (!t || seen.has(t)) {blockers.push('Needs local, nonrecursive prop types');return}
      seen.add(t)
      if (t.type==='TSTypeAliasDeclaration') return members(t.typeAnnotation)
      if (t.type==='TSTypeReference') return members(types.get(entry(t.typeName)))
      if (t.type==='TSIntersectionType') {for (const child of t.types) members(child);return}
      if (t.type==='TSInterfaceDeclaration' && t.extends?.length) blockers.push('Check inherited props before generating')
      const items=t.type==='TSTypeLiteral'?t.members:t.type==='TSInterfaceDeclaration'?t.body.body:undefined
      if (!items) {blockers.push('Requires a manually typed fixture');return}
      for (const item of items) {
        if (item.type!=='TSPropertySignature' || item.computed || !entry(item.key)) {
          blockers.push('Unsupported prop declaration');continue
        }
        prop(entry(item.key),typed(item),!!item.optional)
      }
    }
    if (fn.params.length) members(typed(fn.params[0]))
    const caption=['children','label','title','text','description','placeholder','ariaLabel'].find(key=>typeof defaults[key]==='string')
    if (caption) add(caption,'Review and confirm all of the outstanding changes before you continue','LongLabel')
    if (new Set(states.map(s=>s.name)).size!==states.length) blockers.push('Use distinct manual state names')
    const controls:Contract['control'][]=[]
    walk(fn.body,n=>{
      if (n.type!=='JSXOpeningElement' || n.name.type!=='JSXIdentifier') return
      if (n.name.name==='button') controls.push('button')
      if (n.name.name==='input') {
        const attr=(key:string)=>n.attributes.some(a=>a.type==='JSXAttribute' && a.name.name===key &&
          a.value?.type==='StringLiteral' && a.value.value===(key==='role'?'switch':'checkbox'))
        if (attr('type')) controls.push(attr('role')?'switch':'checkbox')
      }
    })
    if (controls.length===1) {
      const control=controls[0]
      const key=control==='button'?'onClick':'onChange'
      if (defaults[key]===null) contract.control=control
    }
  }
  return result
}

export const keyFor=(target:string)=>createHash('sha256').update(target).digest('hex').slice(0,12)
export const storyId=(target:string)=>'design-loop-'+keyFor(target)
export function fixtureFile(file:string,name:string) {
  const suffix=posix.basename(file,posix.extname(file))===name ? '' : '.'+name
  return file.replace(/\.[^.]+$/,suffix+'.design-loop.stories.'+(/\.[cm]?tsx?$/.test(file)?'tsx':'jsx'))
}
export function generate(file:string,name:string,contract:Contract,selected:Story[]) {
  if (contract.blockers.length || !selected.length) throw Error('Provide a complete reviewed fixture before generation')
  const ts=/\.[mc]?tsx?$/.test(file)
  const target=file+'#'+name
  const module='./'+posix.basename(file).replace(/\.[^.]+$/,'')
  if (!/^[A-Za-z0-9_.-]+$/.test(module.slice(2)) || module==='..' || module==='.') throw Error('Unsupported sibling import')
  const quoted=JSON.stringify
  function args(values:Record<string,Fixture>) {
    return '{ '+Object.entries(values).map(([key,value])=>quoted(key)+': '+(value===null?'fn()':quoted(value))).join(', ')+' }'
  }
  const active=!!contract.control && selected.some(s=>s.name==='Ready')
  const needsMock=Object.values(contract.defaults).includes(null)
  const imports=['expect',...(needsMock?['fn']:[]),...(active?['userEvent','within']:[])]
  const alias=contract.imported==='default'?'Subject':'{ '+contract.imported+' as Subject }'
  const result=[
    '// Generated synthetic fixtures. Review application providers and side effects before running.',
    'import { '+imports.join(', ')+" } from 'storybook/test'",
    'import '+alias+' from '+quoted(module),
    '',
    'export default {',
    '  id: '+quoted(storyId(target))+',',
    '  title: '+quoted('Design Loop/'+name+' '+keyFor(target))+',',
    '  component: Subject,',
    '  args: '+args(contract.defaults)+',',
    '}',
  ]
  for (const state of selected) {
    const interaction=contract.control && state.name==='Ready'
    const callback=contract.control==='button'?'onClick':'onChange'
    const disable=!!contract.control && state.args.disabled===true
    const check=contract.control && contract.control!=='button' && state.args.checked===true
    const role=contract.control==='switch'?'switch':contract.control==='checkbox'?'checkbox':'button'
    const destructure=interaction?'{ canvasElement, args }':'{ canvasElement }'
    const annotation=ts?': { canvasElement: HTMLElement'+(interaction?', args: { '+callback+'?: unknown }':'')+' }':''
    result.push('', 'export const '+state.name+' = {', '  args: '+args(state.args)+',',
      '  play: async ('+destructure+annotation+') => {',
      "    await expect(canvasElement.textContent?.trim() || canvasElement.firstElementChild).toBeTruthy()")
    if (interaction) {
      result.push('    const control = within(canvasElement).getByRole('+quoted(role)+')',
        '    await expect(control).toHaveAccessibleName()',
        '    await userEvent.click(control)',
        '    await expect(args.'+callback+').toHaveBeenCalledTimes(1)')
    }
    if (disable || check) result.push("    await expect(canvasElement.querySelector('"+(role==='button'?'button':'input[type=checkbox]')+"'))."+(disable?'toBeDisabled()':'toBeChecked()'))
    result.push('  },','}')
  }
  const body=result.join('\n')+'\n'
  parseSource(fixtureFile(file,name),body)
  return body
}
