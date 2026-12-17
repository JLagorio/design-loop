import { boundedFindings } from '../discovery/findings.js'
import { isHtmlShell, scan } from '../discovery/source.js'
import { cssBlocks, jsxBlocks, type Block, type Finding, type Report, type Site, type Style } from './collect.js'
import { alias, color, contrast, effective } from './color.js'

type Token = Site & { name: string, value: string | null, uses: number }
type Sample = Site & { value: string, count: number }
type Scale = 'spacing' | 'fontSize' | 'radius' | 'color'
type Samples = Record<Scale, Map<string, Sample>>
const length = /^(\d+(?:\.\d+)?|\.\d+)(px|em|rem)$/
const tokenName = /^--[\w-]{1,96}$/
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
const bySite = (a: Site, b: Site) => compare(a.file, b.file) || a.line - b.line
const inc = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1)

function safeValue(value: string) {
  if (value.length > 100) return null
  return color(value) || alias.test(value) || length.test(value) || /^-?\d{1,4}(?:\.\d{1,4})?%?$/.test(value)
    ? value : null
}

function inventory(blocks: Block[]) {
  const tokens: Token[] = []
  const uses = new Map<string, number>()
  const globals = new Map<string, string>()
  const seen = new Map<string, string | null>()
  for (const block of blocks) {
    for (const { prop, value, file, line } of block.styles) {
      if (tokenName.test(prop)) {
        tokens.push({ name: prop, value: safeValue(value), uses: 0, file, line })
        if (!seen.has(prop)) seen.set(prop, value)
        if (seen.get(prop) !== value) seen.set(prop, null)
        if (block.topLevel && (block.selector === ':root' || block.selector === 'html')) globals.set(prop, value)
      }
      if (!value.includes('var(') || /["']|url\(/i.test(value)) continue
      for (const match of value.matchAll(/\bvar\(\s*(--[\w-]{1,96})\s*[,)]/g)) inc(uses, match[1])
    }
  }
  for (const token of tokens) token.uses = uses.get(token.name) ?? 0
  const namedColors = new Map<string, string>()
  for (const [name, value] of globals) {
    // A themed override anywhere makes global substitution ambiguous.
    if (seen.get(name) === null) { globals.delete(name); continue }
    const hex = color(value)
    if (hex && !namedColors.has(hex)) namedColors.set(hex, name)
  }
  return { tokens, globals, namedColors }
}

function sample(samples: Map<string, Sample>, value: string, style: Style) {
  const prior = samples.get(value)
  if (prior) prior.count++
  else samples.set(value, { value, count: 1, file: style.file, line: style.line })
}

function record(style: Style, samples: Samples, namedColors: Map<string, string>, report: Report) {
  const { prop, value } = style
  if (value.length > 100 || prop.startsWith('--')) return
  if (/^(?:color|background(?:-color)?|border(?:-\w+)?-color|outline-color|fill|stroke|accent-color)$/.test(prop)) {
    const hex = color(value)
    if (!hex) return
    sample(samples.color, hex, style)
    const token = namedColors.get(hex)
    if (token) report(style, 'raw-color', hex + ' matches ' + token + '. Check token intent and scope before replacing it.', 'info')
    return
  }
  const scale = prop === 'font-size' ? samples.fontSize : prop === 'border-radius' ? samples.radius :
    /^(?:padding|margin)(?:-(?:top|right|bottom|left|(?:block|inline)(?:-start|-end)?))?$|^(?:row-|column-)?gap$/.test(prop)
      ? samples.spacing : null
  if (!scale) return
  const pieces = value.split(/\s+/)
  if (pieces.length > 4 || pieces.some(v => !length.test(v) && v !== '0' && v !== 'auto')) return
  const values = new Set<string>()
  for (const part of pieces) {
    const match = length.exec(part)
    if (match && Number(match[1]) > 0) values.add(Number(match[1]) + match[2])
  }
  for (const item of values) sample(scale, item, style)
}

function drift(samples: Map<string, Sample>, rule: string, report: Report) {
  const recurring = new Map<string, Sample[]>()
  for (const item of samples.values()) {
    if (item.count < 3) continue
    const unit = length.exec(item.value)?.[2]
    if (!unit) continue
    if (!recurring.has(unit)) recurring.set(unit, [])
    recurring.get(unit)!.push(item)
  }
  for (const list of recurring.values()) list.sort((a, b) => parseFloat(a.value) - parseFloat(b.value))
  for (const item of samples.values()) {
    if (item.count !== 1) continue
    const unit = length.exec(item.value)?.[2]
    if (!unit) continue
    const choices = recurring.get(unit)
    if (!choices?.length) continue
    const v = parseFloat(item.value)
    let low = 0, high = choices.length
    while (low < high) {
      const mid = (low + high) >>> 1
      if (parseFloat(choices[mid].value) < v) low = mid + 1
      else high = mid
    }
    const delta = (s: Sample) => Math.abs(parseFloat(s.value) - v)
    const close = choices.slice(Math.max(0, low - 1), low + 1).filter(x => delta(x) <= (unit === 'px' ? 1 : 0.0625))
    if (close.length !== 1) continue
    report(item, rule, item.value + ' occurs once near ' + close[0].value + ' (' + close[0].count +
      ' declarations). Check whether the difference is intentional.', 'info')
  }
}

// Read only the winning declaration for each component. Strip function
// arguments so "rgb(0 0 0)" cannot be mistaken for a zero-width outline.
function removedIndicator(styles: Map<string, Style>, kind: 'outline' | 'border') {
  const style = styles.get(kind + '-style')
  const width = styles.get(kind + '-width')
  const ink = styles.get(kind + '-color')
  const words = (value: string) => value.replace(/\([^()]*\)/g, '()').toLowerCase().split(/\s+/)
  if (style && words(style.value).some(v => /^(?:none|hidden|initial|unset)$/.test(v))) return style
  if (width && words(width.value).some(v => /^0(?:\.0+)?(?:px|em|rem|pt)?$/.test(v))) return width
  if (ink && words(ink.value).some(v => /^(?:transparent|#[a-f0-9]{3}0|#[a-f0-9]{6}00)$/.test(v))) return ink
}

function alternate(styles: Map<string, Style>) {
  const shadow = styles.get('box-shadow')?.value
  if (shadow && !/^(?:none|initial|unset|inherit)$/i.test(shadow) && !/transparent/i.test(shadow)) return true
  if (styles.has('outline-style') && !removedIndicator(styles, 'outline')) return true
  return (styles.has('border-style') || styles.has('border-color')) && !removedIndicator(styles, 'border')
}

function focusKey(block: Block) {
  return block.file + '\0' + block.selector?.replace(/:focus-visible\b/g, ':focus')
}

function inspect(blocks: Block[], report: Report) {
  const { tokens, globals, namedColors } = inventory(blocks)
  const scales: Samples = { color: new Map(), spacing: new Map(), fontSize: new Map(), radius: new Map() }
  const focusVisible = new Set<string>()
  const duplicates = new Map<string, Block>()
  for (const block of blocks) {
    if (block.topLevel && block.selector?.includes(':focus-visible') && alternate(effective(block)))
      focusVisible.add(focusKey(block))
  }
  for (const block of blocks) {
    const styles = effective(block)
    for (const style of block.styles) record(style, scales, namedColors, report)
    contrast(block, styles, globals, report)
    const sel = block.selector
    if (!sel) continue
    if (/:focus(?:-visible)?(?![\w-])/.test(sel) && !/:not\(\s*:focus/.test(sel)) {
      const removed = removedIndicator(styles, 'outline')
      if (removed && !alternate(styles) && !(block.topLevel && focusVisible.has(focusKey(block))))
        report(removed, 'focus', 'Outline removed on focus. Check for a visible keyboard focus indicator.')
    }
    if (!block.topLevel || new Set(block.styles.map(x => x.prop)).size < 4 ||
        block.styles.some(x => x.prop.startsWith('--'))) continue
    const key = JSON.stringify(block.styles.map(x => [x.prop, x.value, !!x.important]))
    const first = duplicates.get(key)
    if (!first) duplicates.set(key, block)
    else if (first.selector !== sel) report(block, 'duplicate-style', 'Same ordered declarations as ' +
      first.file + ' line ' + first.line + '. Check whether both styles serve the same purpose.', 'info')
  }
  drift(scales.spacing, 'spacing-drift', report)
  drift(scales.fontSize, 'type-drift', report)
  drift(scales.radius, 'radius-drift', report)
  return { tokens, scales }
}

export function auditDesign(root: string, opts: { maxFiles?: number, maxBytes?: number } = {}) {
  const { files, limits: skipped, sourceDigest } = scan(root, opts)
  const limits = new Set(skipped)
  const findings = boundedFindings<Finding>(1000,limits,'Finding budget reached (1000)')
  const blocks: Block[] = []
  const stats = { files: files.size, css: 0, jsx: 0, skipped: 0 }
  const report: Report = ({ file, line }, rule, message, severity = 'warning') => {
    findings.add({ file, line, rule: 'design.' + rule, severity, message })
  }
  let declarations = 0, failures = 0
  const add = (block: Block) => {
    declarations += block.styles.length
    if (declarations <= 100_000 && blocks.length < 25_000) blocks.push(block)
    else limits.add('Style budget reached (25000 blocks or 100000 declarations)')
  }
  for (const [file, text] of files) {
    try {
      if (/\.css$/i.test(file)) {
        cssBlocks(file, text, add)
        stats.css++
      } else if (/\.(?:[jt]sx|[mc]?js)$/i.test(file) && text.includes('<')) {
        if (jsxBlocks(file, text, add, report)) stats.jsx++
        else stats.skipped++
      } else {
        if (/\.(?:scss|vue|svelte|html)$/i.test(file) && !isHtmlShell(file, text))
          limits.add('Embedded templates and SCSS skipped')
        stats.skipped++
      }
    } catch {
      stats.skipped++
      if (++failures <= 20) limits.add('Could not parse ' + file)
      else limits.add('Additional source parsing failures')
    }
  }
  if (!stats.css && !stats.jsx) limits.add('No analyzable CSS or JSX source')
  const { tokens, scales } = inspect(blocks, report)
  const list = (map: Map<string, Sample>) => {
    if (map.size > 200) limits.add('Scale inventory limited to 200 values per category')
    return [...map.values()].sort((a, b) => b.count - a.count || bySite(a, b) || compare(a.value, b.value)).slice(0, 200)
  }
  if (tokens.length > 2000) limits.add('Token inventory limited to 2000 declarations')
  return {
    sourceDigest, stats, tokens: tokens.sort(bySite).slice(0, 2000),
    scales: { color: list(scales.color), spacing: list(scales.spacing), fontSize: list(scales.fontSize), radius: list(scales.radius) },
    findings: findings.finish().sort((a, b) => bySite(a, b) || compare(a.rule, b.rule)),
    limits: [...limits].sort()
  }
}
