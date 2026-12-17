import { detached, fingerprint } from './fingerprint.js'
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
    ? detached(value) : null
}

function inventory() {
  const tokens: Token[] = []
  const uses = new Map<string, number>()
  const globals = new Map<string, string>()
  const seen = new Map<string, string | null>()
  const focusVisible = new Set<string>()
  function collect(block: Block) {
    if (block.topLevel && block.selector?.includes(':focus-visible') && alternate(effective(block)))
      focusVisible.add(focusKey(block))
    for (const { prop, value, file, line } of block.styles) {
      if (tokenName.test(prop)) {
        const name = detached(prop)
        const literal = safeValue(value)
        tokens.push({ name, value: literal, uses: 0, file, line })
        if (!seen.has(name)) seen.set(name, literal)
        if (seen.get(name) !== literal) seen.set(name, null)
        if (literal && block.topLevel && (block.selector === ':root' || block.selector === 'html')) globals.set(name, literal)
      }
      if (!value.includes('var(') || /["']|url\(/i.test(value)) continue
      for (const match of value.matchAll(/\bvar\(\s*(--[\w-]{1,96})\s*[,)]/g)) inc(uses, detached(match[1]))
    }
  }
  function finish() {
    for (const token of tokens) token.uses = uses.get(token.name) ?? 0
    const namedColors = new Map<string, string>()
    for (const [name, value] of globals) {
      // A themed override anywhere makes global substitution ambiguous.
      if (seen.get(name) === null) { globals.delete(name); continue }
      const hex = color(value)
      if (hex && !namedColors.has(hex)) namedColors.set(hex, name)
    }
    uses.clear()
    seen.clear()
    return { tokens, globals, namedColors, focusVisible }
  }
  return { collect, finish }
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
  return fingerprint([block.file, block.selector?.replace(/:focus-visible\b/g, ':focus')])
}

function inspect(observed: ReturnType<typeof inventory>, report: Report) {
  const { tokens, globals, namedColors, focusVisible } = observed.finish()
  const scales: Samples = { color: new Map(), spacing: new Map(), fontSize: new Map(), radius: new Map() }
  const duplicates = new Map<string, Site & { selector: string }>()
  function check(block: Block) {
    const styles = effective(block)
    for (const style of block.styles) record(style, scales, namedColors, report)
    contrast(block, styles, globals, report)
    const sel = block.selector
    if (!sel) return
    if (/:focus(?:-visible)?(?![\w-])/.test(sel) && !/:not\(\s*:focus/.test(sel)) {
      const removed = removedIndicator(styles, 'outline')
      if (removed && !alternate(styles) && !(block.topLevel && focusVisible.has(focusKey(block))))
        report(removed, 'focus', 'Outline removed on focus. Check for a visible keyboard focus indicator.')
    }
    if (!block.topLevel || new Set(block.styles.map(x => x.prop)).size < 4 ||
        block.styles.some(x => x.prop.startsWith('--'))) return
    const key = fingerprint(block.styles.map(x => [x.prop, x.value, !!x.important]))
    const selector = fingerprint(sel)
    const first = duplicates.get(key)
    if (!first) duplicates.set(key, { selector, file: block.file, line: block.line })
    else if (first.selector !== selector) report(block, 'duplicate-style', 'Same ordered declarations as ' +
      first.file + ' line ' + first.line + '. Check whether both styles serve the same purpose.', 'info')
  }
  function finish() {
    drift(scales.spacing, 'spacing-drift', report)
    drift(scales.fontSize, 'type-drift', report)
    drift(scales.radius, 'radius-drift', report)
    return { tokens, scales }
  }
  return { check, finish }
}

export function auditDesign(root: string, opts: { maxFiles?: number, maxBytes?: number } = {}, prepared = scan(root, opts)) {
  const { files, limits: skipped, sourceDigest } = prepared
  const limits = new Set(skipped)
  const findings: Finding[] = []
  // Discover all tokens and focus alternatives first. Revisit styled files
  // against that global inventory without keeping source blocks across batches.
  const observed = inventory()
  const styled: string[] = []
  const stats = { files: files.size, css: 0, jsx: 0, skipped: 0 }
  const report: Report = ({ file, line }, rule, message, severity = 'warning') => {
    findings.push({ file, line, rule: 'design.' + rule, severity, message })
  }
  const add = (block: Block) => {
    observed.collect(block)
    if (styled.at(-1) !== block.file) styled.push(block.file)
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
      limits.add('Could not parse ' + file)
    }
  }
  if (!stats.css && !stats.jsx) limits.add('No analyzable CSS or JSX source')
  const inspection = inspect(observed, report)
  for (const file of styled) {
    const text = files.get(file)!
    if (/\.css$/i.test(file)) cssBlocks(file, text, inspection.check)
    else jsxBlocks(file, text, inspection.check, () => {})
  }
  const { tokens, scales } = inspection.finish()
  const list = (map: Map<string, Sample>) =>
    [...map.values()].sort((a, b) => b.count - a.count || bySite(a, b) || compare(a.value, b.value))
  return {
    sourceDigest, stats, tokens: tokens.sort(bySite),
    scales: { color: list(scales.color), spacing: list(scales.spacing), fontSize: list(scales.fontSize), radius: list(scales.radius) },
    findings: findings.sort((a, b) => bySite(a, b) || compare(a.rule, b.rule)),
    limits: [...limits].sort()
  }
}
