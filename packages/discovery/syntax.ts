// File-local facts only. Keep location and symbol names, never source text, JSX
// copy, prop values or component implementations in the persisted graph.
import type { Node } from '@babel/types'
import { posix } from 'node:path'
import { parseSource, walk } from './source.js'

interface Declaration {
  kind: 'component' | 'story' | 'model' | 'export' | 'route' | 'state'
  name: string
  line: number
}

export interface Dependency {
  source: string
  line: number
  reexport?: boolean
  bindings: { local: string, imported: string }[]
}

const line = (node: Node) => node.loc?.start.line ?? 1
function name(node: Node | null | undefined) {
  if (node?.type === 'Identifier' || node?.type === 'JSXIdentifier') return node.name
  if (node?.type === 'StringLiteral') return node.value
  return ''
}

function unwrap(value: Node): Node {
  while (value.type === 'TSAsExpression' || value.type === 'TSSatisfiesExpression' ||
         value.type === 'TSTypeAssertion' || value.type === 'TSNonNullExpression') value = value.expression
  return value
}

function called(node: Node | undefined | null) {
  if (node?.type !== 'CallExpression') return ''
  return name(node.callee.type === 'MemberExpression' ? node.callee.property : node.callee)
}

// Uppercase names alone are a poor component signal (e.g. exported constants).
function classify(label: string, value: Node): Declaration['kind'] {
  const node = unwrap(value)
  if (/^TS(?:TypeAlias|Interface|Enum)Declaration$/.test(node.type) ||
      (/(?:Schema|Model)$/.test(label) && node.type === 'CallExpression')) return 'model'
  if (/^[A-Z]/.test(label)) {
    if (['memo', 'forwardRef', 'createClass'].includes(called(node))) return 'component'
    if (/Function|Class/.test(node.type)) {
      let view = false
      walk(node, item => {
        if (item.type === 'JSXElement' || item.type === 'JSXFragment' || called(item) === 'createElement') view = true
      })
      if (view) return 'component'
    }
  }
  return node.type === 'ClassDeclaration' ? 'model' : 'export'
}

function conventionRoute(file: string) {
  const stem = file.replace(/\.[^.]+$/, '')
  const page = /(?:^|\/)pages\/(.+)$/.exec(stem)?.[1]
  if (page && !/^(?:_|api\/)/.test(page)) return '/' + page.replace(/(?:^|\/)index$/, '')
  const app = /(?:^|\/)app\/((?:[^/]+\/)*)page$/.exec(stem)?.[1]
  if (app !== undefined) return '/' + app.split('/').filter(segment => segment && !/^\(.*\)$/.test(segment)).join('/')
}

export function inspectScript(file: string, source: string) {
  const ast = parseSource(file, source)
  const inStory = /\.(?:story|stories)\.[^.]+$/i.test(file)
  const declarations: Declaration[] = []
  const locals = new Map<string, Node>()
  const exports = new Map<string, string>()
  const dependencies: Dependency[] = []
  const renders = new Set<string>()
  let meta: Node | undefined
  let dynamic = false
  const route = conventionRoute(file)
  if (route && !inStory && !/\.(?:test|spec)\./.test(file)) declarations.push({kind:'route', name:route, line:1})

  for (const top of ast.program.body) {
    if (top.type === 'ImportDeclaration') {
      const bindings = top.specifiers.map(s => ({
        local: s.local.name,
        imported: s.type === 'ImportSpecifier' ? name(s.imported) : s.type === 'ImportNamespaceSpecifier' ? '*' : 'default',
      }))
      dependencies.push({source:top.source.value, line:line(top), bindings})
      continue
    }
    if (top.type === 'ExportAllDeclaration') {
      dependencies.push({source:top.source.value, line:line(top), reexport:true, bindings:[]})
      continue
    }
    const named = top.type === 'ExportNamedDeclaration'
    const isDefault = top.type === 'ExportDefaultDeclaration'
    if (named) {
      const bindings: Dependency['bindings'] = []
      for (const s of top.specifiers) {
        const local = s.type === 'ExportSpecifier' ? name(s.local) : '*'
        const exported = name(s.exported)
        if (top.source) bindings.push({local:exported, imported:local})
        else exports.set(exported, local)
      }
      if (top.source) dependencies.push({source:top.source.value, line:line(top), reexport:true, bindings})
    }
    const node = named || isDefault ? top.declaration : top
    if (!node) continue
    if (isDefault) {
      meta = unwrap(node)
      if (meta.type === 'Identifier') { exports.set('default', meta.name); continue }
    }
    if (node.type === 'VariableDeclaration') {
      for (const item of node.declarations) {
        const id = name(item.id)
        if (id && item.init) locals.set(id, item.init)
        if (id && named) exports.set(id, id)
      }
    } else if (isDefault || ('id' in node && node.id?.type === 'Identifier')) {
      const id = ('id' in node && name(node.id)) || posix.basename(file).split('.')[0]
      locals.set(id, node)
      if (isDefault || named) exports.set(isDefault ? 'default' : id, id)
    }
  }

  // CSF supports inline metadata and "const meta = {…} satisfies Meta; export default meta".
  let component = ''
  let dynamicStories = false
  let include: Set<string> | undefined, exclude: Set<string> | undefined
  if (inStory) {
    if (meta?.type === 'Identifier') meta = unwrap(locals.get(meta.name) ?? meta)
    if (meta?.type !== 'ObjectExpression') dynamicStories = true
    else {
      for (const prop of meta.properties) {
        if (prop.type === 'SpreadElement' || (prop.computed && prop.key.type !== 'StringLiteral')) {
          dynamicStories = true
          continue
        }
        const key = name(prop.key)
        if (key === 'includeStories' || key === 'excludeStories') {
          // Do not execute project predicates, arbitrary regexes, or expressions.
          const value = prop.type === 'ObjectProperty' ? unwrap(prop.value) : prop
          if (value.type !== 'ArrayExpression') { dynamicStories = true; continue }
          const labels = new Set<string>()
          for (const item of value.elements) {
            if (item?.type === 'StringLiteral') labels.add(item.value)
            else dynamicStories = true
          }
          if (key === 'includeStories') include = labels
          else exclude = labels
        }
        if (prop.type !== 'ObjectProperty') continue
        if (key === 'component' || (key === 'render' && !component)) {
          const value = unwrap(prop.value)
          if (value.type === 'Identifier') component = value.name
        }
      }
    }
  }

  const publicNames = new Set(exports.values())
  const stories = new Map<string, string[]>()
  if (inStory && !dynamicStories) for (const [label, local] of exports) {
    if (label === 'default' || (include && !include.has(label)) || exclude?.has(label)) continue
    if (!stories.has(local)) stories.set(local, [])
    stories.get(local)!.push(label)
  }
  for (const [id, value] of locals) {
    const kind = classify(id, value)
    if (inStory && kind !== 'model') {
      const labels = stories.get(id)
      if (labels) for (const label of labels) declarations.push({kind:'story', name:label, line:line(value)})
      else if (publicNames.has(id) && id !== exports.get('default'))
        declarations.push({kind:'export', name:id, line:line(value)})
    } else if (publicNames.has(id) || kind !== 'export') {
      declarations.push({kind, name:id, line:line(value)})
    }
  }

  function addPath(value: string, node: Node) {
    if (value && /^[\w/:*.[\]()-]+$/.test(value)) declarations.push({kind:'route', name:value, line:line(node)})
  }
  walk(ast.program, node => {
    if (node.type === 'ImportExpression' || (node.type === 'CallExpression' && name(node.callee) === 'require')) {
      const spec = node.type === 'ImportExpression' ? node.source : node.arguments[0]
      if (spec?.type === 'StringLiteral') dependencies.push({source:spec.value, bindings:[], line:line(node)})
      else dynamic = true
    }
    if (node.type === 'VariableDeclarator' && node.id.type === 'ArrayPattern' &&
        ['useState', 'useReducer'].includes(called(node.init))) {
      const state = name(node.id.elements[0])
      if (state) declarations.push({kind:'state', name:state, line:line(node)})
    }
    if (node.type === 'JSXOpeningElement') {
      const label = name(node.name)
      if (/^[A-Z]/.test(label)) renders.add(label)
      for (const attr of node.attributes) {
        if (attr.type !== 'JSXAttribute') continue
        const key = name(attr.name)
        if (/^on[A-Z]/.test(key)) declarations.push({kind:'state', name:key, line:line(attr)})
        if (label === 'Route' && key === 'path' && attr.value?.type === 'StringLiteral') addPath(attr.value.value, attr)
      }
    }
    if (node.type === 'ObjectExpression') {
      let path = '', handler = false
      for (const prop of node.properties) {
        if (prop.type !== 'ObjectProperty' || prop.computed) continue
        if (name(prop.key) === 'path' && prop.value.type === 'StringLiteral') path = prop.value.value
        if (['component', 'Component', 'element', 'children'].includes(name(prop.key))) handler = true
      }
      if (handler) addPath(path, node)
    }
  })
  return {declarations, exports, dependencies, renders, component, dynamic, dynamicStories}
}
