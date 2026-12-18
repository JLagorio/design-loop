import type { JSXOpeningElement, Node } from '@babel/types'
import { parseSource, walk } from '../discovery/source.js'
import type { Peer, Site } from './peer-types.js'

const idName = (node?: Node | null) =>
  node?.type === 'Identifier' || node?.type === 'JSXIdentifier' ? node.name : ''
const strLiteral = (node?: Node | null) => (node?.type === 'StringLiteral' ? node.value : undefined)
const memberTail = (node?: Node | null) =>
  !node ? '' : node.type === 'MemberExpression' ? idName(node.property) : idName(node)

function attrValue(el: JSXOpeningElement, key: string) {
  const attr = el.attributes.find(a => a.type === 'JSXAttribute' && a.name.name === key)
  if (attr?.type === 'JSXAttribute') {
    return attr.value?.type === 'JSXExpressionContainer' ? attr.value.expression : attr.value
  }
}

function emptyArg(node?: Node | null) {
  if (!node) return false
  if (node.type === 'StringLiteral') return node.value === '' || node.value === 'all'
  if (node.type === 'NullLiteral') return true
  if (node.type === 'Identifier') return node.name === 'undefined'
  if (node.type === 'ObjectExpression') return node.properties.length === 0
  if (node.type === 'ArrayExpression') return node.elements.length === 0
  return false
}

// --- 1. Teammate / Assignee Picker Drift ---
const TEAMMATE_IDENT =
  /^(?:assignee|teammate|member|reviewer|owner|technician|specialist|approver)(?:Id|Ids|Picker|Select|Input|Menu|Modal|Drawer|List)?$/i
const TEAMMATE_ACTION =
  /^(?:onAssign|setAssignee|assignTo|selectMember|pickTeammate|chooseReviewer|onSelectAssignee|onPickTeammate|assignUser|selectAssignee)$/i

type PickerMechanism =
  | 'native-select'
  | 'combobox'
  | 'radio-list'
  | 'listbox-menu'
  | 'modal-picker'
  | 'button-list'

type TeammateSite = {
  site: Site
  mechanism: PickerMechanism
  hasKeyboard: boolean
  hasConfirmation: boolean
}

function detectTeammatePickers(file: string, ast: Node): TeammateSite[] {
  let hasTeammateSignal = false
  const controls: {
    site: Site
    tag: string
    role: string
    type: string
    hasPopup: string
    hasKeyboard: boolean
    hasConfirmation: boolean
  }[] = []
  let hasDialog = false
  let hasKeyboard = false
  let hasMappedButtons = false

  walk(ast, node => {
    if (node.type === 'Identifier' || node.type === 'JSXIdentifier') {
      if (TEAMMATE_IDENT.test(node.name) || TEAMMATE_ACTION.test(node.name)) hasTeammateSignal = true
    }
    if (node.type === 'CallExpression' && memberTail(node.callee) === 'map') {
      let rendersButton = false
      walk(node, inner => {
        if (inner.type === 'JSXOpeningElement') {
          const tag = idName(inner.name)
          if (tag === 'button' || tag === 'Button') rendersButton = true
        }
      })
      if (rendersButton) hasMappedButtons = true
    }
    if (node.type === 'JSXOpeningElement') {
      const tag = idName(node.name)
      const role = strLiteral(attrValue(node, 'role')) ?? ''
      const type = strLiteral(attrValue(node, 'type')) ?? ''
      const hasPopup = strLiteral(attrValue(node, 'aria-haspopup')) ?? ''
      const onKeyDown = attrValue(node, 'onKeyDown')
      if (onKeyDown) hasKeyboard = true
      if (tag === 'dialog' || /(?:Dialog|Modal)$/.test(tag) || role === 'dialog') hasDialog = true

      const isPickerControl =
        tag === 'select' ||
        /Select$/.test(tag) ||
        role === 'combobox' ||
        role === 'listbox' ||
        role === 'radiogroup' ||
        hasPopup === 'listbox' ||
        (tag === 'input' && type === 'radio') ||
        /^(?:Combobox|Autocomplete|TeammatePicker|AssigneePicker|MemberPicker|UserPicker)$/i.test(tag)
      if (isPickerControl) {
        controls.push({
          site: { file, line: node.loc?.start.line ?? 1 },
          tag,
          role,
          type,
          hasPopup,
          hasKeyboard: Boolean(onKeyDown || tag === 'select' || (tag === 'input' && type === 'radio')),
          hasConfirmation: hasDialog
        })
      }
    }
  })

  if (!hasTeammateSignal) return []
  if (!controls.length && hasMappedButtons) {
    let buttonSite: Site = { file, line: 1 }
    walk(ast, node => {
      if (node.type === 'JSXOpeningElement' && (idName(node.name) === 'button' || idName(node.name) === 'Button')) {
        if (buttonSite.line === 1) buttonSite = { file, line: node.loc?.start.line ?? 1 }
      }
    })
    return [{ site: buttonSite, mechanism: hasDialog ? 'modal-picker' : 'button-list', hasKeyboard, hasConfirmation: hasDialog }]
  }
  return controls.map(c => {
    let mechanism: PickerMechanism = 'button-list'
    if (c.tag === 'select' || /Select$/.test(c.tag)) mechanism = 'native-select'
    else if (c.role === 'combobox' || /Combobox|Autocomplete/i.test(c.tag)) mechanism = 'combobox'
    else if (c.role === 'radiogroup' || (c.tag === 'input' && c.type === 'radio')) mechanism = 'radio-list'
    else if (c.role === 'listbox' || c.hasPopup === 'listbox') mechanism = 'listbox-menu'
    else if (hasDialog) mechanism = 'modal-picker'
    return {
      site: c.site,
      mechanism,
      hasKeyboard: c.hasKeyboard || hasKeyboard,
      hasConfirmation: hasDialog || c.hasConfirmation
    }
  })
}

// --- 2. Filter Reset on Panel/Dialog Close ---
const FILTER_STATE = /^(?:filter|query|search|searchTerm|activeFilter|selectedFilter|statusFilter|queueFilter)$/i
const CLOSE_HANDLER = /^(?:handle|on)?(?:Close|Cancel|Dismiss|Back|Exit)(?:Panel|Drawer|Modal|Dialog|Review|Detail)?$/i
const CLOSE_PROP = /^(?:onClose|onCancel|onDismiss|onBack|onRequestClose)$/

function detectFilterResetOnClose(file: string, ast: Node): Site[] {
  const filterSetters = new Set<string>()
  const clearHelpers = new Set<string>()
  const sites: Site[] = []

  walk(ast, node => {
    if (
      node.type === 'VariableDeclarator' &&
      node.id.type === 'ArrayPattern' &&
      node.id.elements.length >= 2 &&
      node.id.elements[0]?.type === 'Identifier' &&
      node.id.elements[1]?.type === 'Identifier'
    ) {
      const stateName = node.id.elements[0].name
      const setterName = node.id.elements[1].name
      if (FILTER_STATE.test(stateName)) filterSetters.add(setterName)
      if (/^searchParams$/i.test(stateName)) filterSetters.add(setterName)
    }
  })

  if (!filterSetters.size) return []

  const checkBody = (fnNode: Node, siteLine: number) => {
    let resets = false
    walk(fnNode, inner => {
      if (inner.type !== 'CallExpression') return
      const callee = idName(inner.callee) || memberTail(inner.callee)
      if (filterSetters.has(callee) && inner.arguments.length >= 1 && emptyArg(inner.arguments[0])) {
        resets = true
      }
      if (/^(?:clear|reset)(?:Filter|Filters|Query|Search)$/i.test(callee) || clearHelpers.has(callee)) {
        resets = true
      }
    })
    if (resets) sites.push({ file, line: siteLine })
  }

  walk(ast, node => {
    if (node.type === 'FunctionDeclaration' && node.id && CLOSE_HANDLER.test(node.id.name)) {
      checkBody(node.body, node.loc?.start.line ?? 1)
    }
    if (
      node.type === 'VariableDeclarator' &&
      node.id.type === 'Identifier' &&
      CLOSE_HANDLER.test(node.id.name) &&
      (node.init?.type === 'ArrowFunctionExpression' || node.init?.type === 'FunctionExpression')
    ) {
      checkBody(node.init.body, node.loc?.start.line ?? 1)
    }
    if (node.type === 'JSXAttribute' && node.name.type === 'JSXIdentifier' && CLOSE_PROP.test(node.name.name)) {
      const expr = node.value?.type === 'JSXExpressionContainer' ? node.value.expression : undefined
      if (expr && (expr.type === 'ArrowFunctionExpression' || expr.type === 'FunctionExpression')) {
        checkBody(expr.body, node.loc?.start.line ?? 1)
      }
    }
  })

  return sites
}

// --- 3. Orthogonal Work-Shape Matrix (Column vs. Row across shared domain noun) ---
type WorkShape = {
  file: string
  line: number
  shape: 'column' | 'row'
  nouns: string[]
}

const DOMAIN_STOP = new Set([
  'page', 'view', 'screen', 'panel', 'modal', 'dialog', 'drawer', 'card', 'item', 'list', 'queue',
  'matrix', 'table', 'grid', 'detail', 'details', 'overview', 'index', 'app', 'form', 'picker',
  'select', 'button', 'component', 'feature', 'features', 'pages', 'views', 'screens', 'src', 'ui'
])

function pathNouns(file: string): string[] {
  return file
    .replace(/\.[^.]+$/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(w => w.length >= 4 && !DOMAIN_STOP.has(w))
    .map(w => (w.endsWith('s') && w.length > 4 ? w.slice(0, -1) : w))
}

function classifyWorkShape(file: string, ast: Node): WorkShape | null {
  const nouns = [...new Set(pathNouns(file))]
  if (!nouns.length) return null

  const rowSignal = /(?:Queue|Matrix|Table|Grid|Overview|List|Across)\b/i.test(file)
  const colSignal = /(?:Detail|Summary|Signoff|Checklist)\b/i.test(file)
  let mapCount = 0
  let sectionKeys = new Set<string>()
  let hasSingleIdParam = false

  walk(ast, node => {
    if (node.type === 'CallExpression' && memberTail(node.callee) === 'map') mapCount++
    if (node.type === 'Identifier' && /^(?:assessmentId|recordId|itemId|ticketId|entityId)$/i.test(node.name)) {
      hasSingleIdParam = true
    }
    if (node.type === 'JSXOpeningElement') {
      const tag = idName(node.name)
      if (/^(?:Access|Backup|Backups|Retention|Recovery|Logs|Evidence|Findings|Checks|Controls|Review)Section$/i.test(tag)) {
        sectionKeys.add(tag.toLowerCase())
      }
    }
    if (node.type === 'FunctionDeclaration' && node.id) {
      if (/(?:Queue|Matrix|Table|Grid|Overview|List|Across)/i.test(node.id.name)) {
        // tracked via rowSignal
      }
    }
  })

  if (rowSignal && mapCount >= 1 && !colSignal) {
    return { file, line: 1, shape: 'row', nouns }
  }
  if ((colSignal || hasSingleIdParam) && sectionKeys.size >= 2 && !rowSignal) {
    return { file, line: 1, shape: 'column', nouns }
  }
  return null
}

export function workflowPeers(files: Map<string, string>, target: string): Peer[] {
  const parsed = new Map<string, Node>()
  for (const file of [...files.keys()].sort()) {
    if (!/\.[mc]?[jt]sx?$/i.test(file)) continue
    const source = files.get(file)!
    if (!source.includes('<') && !source.includes('useState')) continue
    try {
      parsed.set(file, parseSource(file, source))
    } catch {
      // Skipped syntax errors are reported by the main graph pass.
    }
  }

  const peers: Peer[] = []

  // 1. Teammate picker drift
  const teammateSites: TeammateSite[] = []
  for (const [file, ast] of parsed) {
    teammateSites.push(...detectTeammatePickers(file, ast))
  }
  const targetTeammate = teammateSites.filter(s => s.site.file === target)
  const otherTeammate = teammateSites.filter(s => s.site.file !== target)
  if (targetTeammate.length && otherTeammate.length) {
    const mechanisms = new Set(teammateSites.map(s => s.mechanism))
    const keyDiff = new Set(teammateSites.map(s => s.hasKeyboard)).size > 1
    const confirmDiff = new Set(teammateSites.map(s => s.hasConfirmation)).size > 1
    if (mechanisms.size >= 2 || keyDiff || confirmDiff || new Set(teammateSites.map(s => s.site.file)).size >= 3) {
      const ordered = [...targetTeammate, ...otherTeammate].map(s => s.site)
      const list = [...mechanisms].sort().join(', ')
      peers.push({
        rule: 'teammate-picker-drift',
        sites: ordered,
        observation:
          `Teammate or assignee selection appears across ${new Set(ordered.map(s => s.file)).size} files using ${mechanisms.size} interaction mechanisms (${list}).`,
        check:
          'Compare keyboard selection, confirmation, disabled reasons and empty states across each picker.',
        exception:
          'Keep a lighter picker when assigning a single owner inline differs from selecting multiple reviewers.'
      })
    }
  }

  // 2. Filter reset on close
  const resetSites: Site[] = []
  for (const [file, ast] of parsed) {
    resetSites.push(...detectFilterResetOnClose(file, ast))
  }
  const targetResets = resetSites.filter(s => s.file === target)
  if (targetResets.length) {
    peers.push({
      rule: 'filter-reset-on-close',
      sites: [...targetResets, ...resetSites.filter(s => s.file !== target)],
      observation:
        'A close, cancel or dismiss handler clears active filter or search state, which can drop the user’s place between items.',
      check:
        'Open item 6 with an active filter, close or dismiss the panel, and confirm the filter and list position remain intact for item 7.',
      exception:
        'Reset only when an explicit Clear Filters action is triggered, or when switching to a separate queue.'
    })
  }

  // 3. Orthogonal work-shape matrix (column vs row on shared domain noun)
  const shapes: WorkShape[] = []
  for (const [file, ast] of parsed) {
    const shape = classifyWorkShape(file, ast)
    if (shape) shapes.push(shape)
  }
  const targetShape = shapes.find(s => s.file === target)
  if (targetShape) {
    const opposite = targetShape.shape === 'column' ? 'row' : 'column'
    const counterparts = shapes.filter(
      s => s.shape === opposite && s.nouns.some(n => targetShape.nouns.includes(n))
    )
    if (counterparts.length) {
      peers.push({
        rule: 'work-shape-matrix',
        sites: [
          { file: targetShape.file, line: targetShape.line },
          ...counterparts.map(c => ({ file: c.file, line: c.line }))
        ],
        observation:
          'Two views operate on the same domain records in orthogonal directions: one finishes one record across checks (column), while another reviews one requirement across records (row).',
        check:
          'Verify whether two roles use these views differently, and whether changes or exceptions in one surface stay visible in the other.',
        exception:
          'Keep both entry points separate when one role signs off a single record while a specialist audits one requirement across all records.'
      })
    }
  }

  return peers
}

