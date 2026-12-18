import type {JSXOpeningElement, Node} from '@babel/types'
import {parseSource, walk} from '../discovery/source.js'
import type {Peer} from './peer-types.js'

type Site = Peer['sites'][number]
type Picker = {
  site:Site, shared:boolean, trigger:boolean, popup:boolean, list:boolean,
  enter:boolean, arrows:boolean, active:boolean, blank:boolean, first:boolean
}
type Panel = {
  popup:boolean, inputs:JSXOpeningElement[], trigger?:JSXOpeningElement, wrapper?:JSXOpeningElement,
  list?:JSXOpeningElement, option?:boolean, choice?:boolean, active?:boolean
}
type Owner = {named:boolean, shared:boolean, handlers:Map<string,Node>, panels:Panel[]}
type Context = {owner:Owner, panel?:Panel, mapped?:boolean, menu?:boolean, inList?:boolean}

const name = (node?:Node|null) => node?.type==='Identifier' || node?.type==='JSXIdentifier' ? node.name : ''
const text = (node?:Node|null) => node?.type==='StringLiteral' ? node.value : undefined
const member = (node:Node) => node.type==='MemberExpression' ? name(node.property) : name(node)
function prop(el:JSXOpeningElement|undefined,key:string) {
  const attr=el?.attributes.find(a=>a.type==='JSXAttribute' && a.name.name===key)
  if (attr?.type==='JSXAttribute') return attr.value?.type==='JSXExpressionContainer' ? attr.value.expression : attr.value
}
function active(el:JSXOpeningElement) {
  return !!(prop(el,'aria-activedescendant') || prop(el,'ariaActivedescendant') || prop(el,'activeDescendant'))
}

function searchField(el:JSXOpeningElement) {
  if (text(prop(el,'type'))==='search' || text(prop(el,'role'))==='searchbox' || name(el.name)==='SearchInput')
    return true
  const value=prop(el,'value')
  return !!(value && /^(?:q|query|filter|search|term|keyword)(?:Text|Query|Term)?$/i.test(member(value)))
}

// An unrelated field can share the same form as a dropdown. Prefer an input
// explicitly linked to this list, then its button, before inferring by proximity.
function controlFor(panel:Panel) {
  const id=prop(panel.list,'id')
  function link(el:JSXOpeningElement) {
    const refs=prop(el,'aria-controls') ?? prop(el,'ariaControls')
    const listId=text(id), ids=text(refs)
    if (listId && ids) return ids.split(/\s+/).includes(listId)
    if (name(id) && name(id)===name(refs)) return true
  }
  const inputs=panel.inputs.filter(el=>link(el)!==false)
  const trigger=panel.trigger && link(panel.trigger)!==false ? panel.trigger : undefined
  return inputs.find(link) ?? trigger ?? inputs.find(el=>text(prop(el,'role'))==='combobox') ??
    inputs.find(searchField) ?? inputs[0]
}

// An action per row could be deletion, navigation or a menu. Without option
// roles, require a selection callback or an actual checkable choice.
function chooses(node:Node|undefined|null) {
  if (!node) return false
  const selection=/^(?:on)?(?:pick|select|choose|change|link|setValue|setSelected)$/i
  let found=selection.test(member(node))
  walk(node,n=>{
    if (n.type==='CallExpression' && selection.test(member(n.callee))) found=true
  })
  return found
}

// Look only at the control, its listbox and their outer wrapper. A nearby
// shortcut, placeholder or helper may mention the same keys.
function keyboard(owner:Owner,panel:Panel,control:JSXOpeningElement) {
  const keys=new Set<string>()
  let blank=false,first=false
  for (const el of [control,panel.list,panel.wrapper]) {
    const ref=prop(el,'onKeyDown')
    const handler=ref?.type==='Identifier' ? owner.handlers.get(ref.name) : ref
    if (!handler) continue
    walk(handler,n=>{
      if (n.type==='BinaryExpression' && /^(?:===?|!==?)$/.test(n.operator)) {
        if (member(n.left)==='key') keys.add(text(n.right) ?? '')
        if (member(n.right)==='key') keys.add(text(n.left) ?? '')
        if (text(n.left)==='' || text(n.right)==='') blank=true
      }
      if (n.type==='SwitchStatement' && member(n.discriminant)==='key')
        for (const branch of n.cases) keys.add(text(branch.test) ?? '')
      if (n.type==='MemberExpression' && n.computed && n.property.type==='NumericLiteral' &&
          n.property.value===0) first=true
    })
  }
  const enter=keys.has('Enter')
  return {enter,arrows:keys.has('ArrowUp') || keys.has('ArrowDown'),blank:enter && blank,first:enter && first}
}

function controls(file:string,source:string):Picker[] {
  if (!/\.[mc]?(?:jsx?|tsx)$/i.test(file) || !source.includes('<') ||
      !/(?:listbox|combobox|onChange|onInput|search)/i.test(source)) return []
  let ast
  try { ast=parseSource(file,source) } catch { return [] }
  const owners:Owner[]=[]
  const contexts=new WeakMap<Node,Context>()
  const exported=new Set<Node>()
  for (const top of ast.program.body) {
    if (top.type!=='ExportDefaultDeclaration' && top.type!=='ExportNamedDeclaration') continue
    const decl=top.declaration
    if (decl?.type==='VariableDeclaration') for (const part of decl.declarations) exported.add(part)
    else if (decl) exported.add(decl)
  }
  walk(ast.program,(node,parent)=>{
    let ctx=parent && contexts.get(parent)
    if (node.type==='FunctionDeclaration' || node.type==='FunctionExpression' || node.type==='ArrowFunctionExpression') {
      const variable=parent?.type==='VariableDeclarator' ? parent : undefined
      const label=variable ? name(variable.id) : 'id' in node ? name(node.id) : ''
      if (/^[A-Z]/.test(label) || parent?.type==='ExportDefaultDeclaration') {
        const named=/(?:Picker|ComboBox|Combobox|Typeahead|Autocomplete|Dropdown)$/.test(label)
        const shared=exported.has(variable ?? node) && (named || /(?:^|\/)(?:ui|shared|components|primitives|design-system)\//i.test(file))
        ctx={owner:{named,shared,handlers:new Map(),panels:[]}}
        owners.push(ctx.owner)
      } else if (ctx && label) ctx.owner.handlers.set(label,node)
    }
    if (!ctx) return
    if (node.type==='VariableDeclarator' && node.init?.type==='CallExpression' &&
        member(node.init.callee)==='useCallback') {
      const callback=node.init.arguments[0]
      if (callback?.type==='ArrowFunctionExpression' || callback?.type==='FunctionExpression')
        ctx.owner.handlers.set(name(node.id),callback)
    }
    if (node.type==='CallExpression' && node.callee.type==='MemberExpression' && member(node.callee)==='map')
      ctx={...ctx,mapped:true}
    if (node.type==='JSXElement' || node.type==='JSXFragment') {
      const el=node.type==='JSXElement' ? node.openingElement : undefined
      const tag=name(el?.name), role=text(prop(el,'role'))
      const popup=role==='dialog' || tag==='dialog' || (role!=='listbox' && /(?:Popover|Dialog|Modal)$/.test(tag))
      if (!ctx.panel || popup) {
        const panel:Panel={popup,wrapper:el,inputs:[]}
        ctx.owner.panels.push(panel)
        ctx={owner:ctx.owner,panel}
      }
      if (role==='menu' || role==='menuitem' || tag==='Menu') ctx={...ctx,menu:true}
      if (role==='listbox') ctx={...ctx,inList:true}
    }
    contexts.set(node,ctx)
    const panel=ctx.panel
    if (node.type!=='JSXOpeningElement' || !panel || ctx.menu) return
    const tag=name(node.name), role=text(prop(node,'role')), type=prop(node,'type')
    if (role==='listbox') panel.list=node
    if (ctx.inList && role==='option') panel.option=true
    const button=tag==='button' || tag==='Button'
    if (button && text(prop(node,'aria-haspopup'))==='listbox') panel.trigger=node
    const textbox=role==='textbox' || role==='searchbox' || (/^(?:input|Input|TextInput|TextField|SearchInput)$/.test(tag) &&
      (type===undefined || /^(?:text|search)$/.test(text(type) ?? '')))
    if (textbox) panel.inputs.push(node)
    if (!textbox && role==='combobox' && active(node)) panel.active=true
    if (ctx.mapped && (button && chooses(prop(node,'onClick')) ||
        tag==='input' && /^(?:radio|checkbox)$/.test(text(type) ?? '') && prop(node,'onChange'))) panel.choice=true
  })
  const out:Picker[]=[]
  for (const owner of owners) for (const panel of owner.panels) {
    const control=controlFor(panel)
    if (!control) continue
    const trigger=control===panel.trigger
    const list=!!(panel.list && panel.option)
    const search=!trigger && panel.choice && (panel.popup || owner.named) &&
      (searchField(control) || owner.named && (prop(control,'onChange') || prop(control,'onInput')))
    if (!list && !search) continue
    out.push({site:{file,line:control.loc?.start.line ?? 1},shared:owner.shared,trigger,
      popup:panel.popup,list,active:!!panel.active || active(control) || !!panel.list && active(panel.list),
      ...keyboard(owner,panel,control)})
  }
  return out
}

const phrases=new Intl.ListFormat('en',{style:'long',type:'conjunction'})
function evidence(p:Picker,who:string) {
  const signs:string[]=[]
  if (p.enter || p.arrows) signs.push('checks '+(p.enter && p.arrows ? 'Enter and arrow keys' : p.enter ? 'Enter' : 'arrow keys'))
  if (p.first) signs.push('reads index zero')
  if (p.blank) signs.push('tests for an empty string')
  if (p.active) signs.push('references an active descendant')
  return who+(signs.length ? phrases.format(signs) : 'has no detected Enter, arrow key or active descendant references')+'.'
}

export function pickerPeers(files:Map<string,string>,target:string):Peer[] {
  const here=controls(target,files.get(target) ?? '')
  if (!here.length) return []
  const peers:Peer[]=[]
  const other=[...files.keys()].sort().filter(f=>f!==target).flatMap(f=>controls(f,files.get(f)!))
  for (const a of here) {
    const candidates=other.filter(b=>a.trigger===b.trigger)
    const difference=(b:Picker)=>Number(a.arrows!==b.arrows)+Number(a.active!==b.active)+
      Number(a.enter!==b.enter)+Number(a.blank!==b.blank)+Number(a.first!==b.first)
    // Lead with one inspectable difference, preferring explicit listbox peers
    // when available. Keep the remaining candidates for further investigation.
    const score=(b:Picker)=>difference(b)*4+Number(a.list && b.list)*5+Number(a.enter && b.enter)*2+Number(a.popup===b.popup)
    const b=candidates.filter(b=>difference(b)>0).sort((x,y)=>score(y)-score(x))[0]
    if (b) peers.push({
      rule:'picker-interaction',sites:[a.site,b.site],
      observation:evidence(a,'The target ')+' '+evidence(b,'The other site '),
      check:a.trigger ? 'Open with Enter, arrow to both ends and press Enter again. Compare the announced and committed choices.' :
        'Press Enter with an empty field, then filter, arrow through results, clear and retry. Compare the active option announced with the action taken.',
      exception:'Navigation may preselect a destination. Editing or replacing a value may require an explicit choice.'
    })
    const similar=(b:Picker)=>Number(b.shared)*4+Number(b.list===a.list)*2+Number(b.popup===a.popup)
    const reuse=candidates.filter(c=>c!==b).sort((x,y)=>similar(y)-similar(x))
    if (reuse.length) peers.push({
      rule:'picker-reuse',sites:[a.site,...reuse.map(c=>c.site)],
      observation:a.trigger ? 'These sites implement a listbox button and options.' :
        'These sites combine a text field with selectable results in separate implementations.',
      check:'Compare opening focus, selection, Escape and focus return. Check whether the same control can support both workflows.',
      exception:'A multi-select list can stay open across choices. A single choice may immediately commit and close.'
    })
    if (!candidates.length && a.list) {
      const alternatives=other.filter(c=>c.list && c.trigger!==a.trigger)
      if (alternatives.length) peers.push({
        rule:'picker-alternative',sites:[a.site,...alternatives.map(c=>c.site)],
        observation:'A button and a text field both appear alongside listboxes with options.',
        check:'Compare how each list opens, which option has focus and what gets selected on Enter.',
        exception:'A text field needs editing and filtering behavior that a fixed-choice button may lack.'
      })
    }
  }
  return peers
}
