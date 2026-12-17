import type { Block, Report, Style } from './collect.js'

// A small, explicit set. Skip anything requiring browser parsing, alpha
// compositing or color-space conversion.
const basicColors = new Map([
  ['black', '#000000'], ['silver', '#c0c0c0'], ['gray', '#808080'], ['white', '#ffffff'],
  ['maroon', '#800000'], ['red', '#ff0000'], ['purple', '#800080'], ['fuchsia', '#ff00ff'],
  ['green', '#008000'], ['lime', '#00ff00'], ['olive', '#808000'], ['yellow', '#ffff00'],
  ['navy', '#000080'], ['blue', '#0000ff'], ['teal', '#008080'], ['aqua', '#00ffff']
])

export function color(input: string): string | undefined {
  if (input.length > 64) return
  const value = input.toLowerCase()
  if (basicColors.has(value)) return basicColors.get(value)
  if (/^#[0-9a-f]{6}$/.test(value)) return value
  if (/^#[0-9a-f]{3}$/.test(value)) return '#' + value.slice(1).split('').map(c => c + c).join('')
  if (!value.startsWith('rgb(') || !value.endsWith(')')) return
  const rgb = value.slice(4, -1).trim()
  const parts = rgb.includes(',') ? rgb.split(',').map(item => item.trim()) : rgb.split(/\s+/)
  if (parts.length !== 3 || !parts.every(item => /^\d{1,3}$/.test(item))) return
  const channels = parts.map(Number)
  if (channels.every(c => c <= 255))
    return '#' + channels.map(c => c.toString(16).padStart(2, '0')).join('')
}

function luminance(hex: string) {
  const [red, green, blue] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

export const alias = /^var\(\s*(--[\w-]{1,96})\s*\)$/

// Preserve !important and source order for repeated properties. Shorthands
// participate in the cascade independently for each of their longhands.
export function effective(block: Block) {
  const map = new Map<string, Style>()
  function set(key: string, style: Style) {
    if (style.important || !map.get(key)?.important) map.set(key, style)
  }
  for (const style of block.styles) {
    set(style.prop, style)
    if (style.prop === 'background') {
      set('background-color', style)
      set('background-image', style)
    } else if (style.prop === 'outline' || style.prop === 'border') {
      for (const part of ['width', 'style', 'color']) set(style.prop + '-' + part, style)
    }
  }
  return map
}

function resolveColor(value: string, local: Map<string, Style>, globals: Map<string, string>) {
  let inherited = false
  const visited = new Set<string>()
  while (true) {
    const name = alias.exec(value)?.[1]
    if (!name) return color(value)
    // Inherited properties resolve their var() references at the ancestor.
    // A local override of a dependency cannot change that computed value.
    if (!local.has(name)) inherited = true
    const key = (inherited ? 'global:' : 'local:') + name
    if (visited.has(key)) return
    visited.add(key)
    const next = inherited ? globals.get(name) : local.get(name)?.value
    if (!next) return
    value = next
  }
}

export function contrast(block: Block, local: Map<string, Style>, globals: Map<string, string>, report: Report) {
  const text = local.get('color')
  const background = local.get('background-color')
  if (!text || !background || /:disabled|\[disabled\]/i.test(block.selector ?? '')) return
  const image = local.get('background-image')
  if (image && image !== background && image.value !== 'none' && !color(image.value)) return
  if (['opacity', 'filter', 'mix-blend-mode', 'background-blend-mode'].some(k => local.has(k))) return
  const fg = resolveColor(text.value, local, globals)
  const bg = resolveColor(background.value, local, globals)
  if (!fg || !bg) return
  const a = luminance(fg)
  const b = luminance(bg)
  const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  const size = Number(/^([\d.]+)px$/.exec(local.get('font-size')?.value ?? '')?.[1])
  const bold = /^(?:bold|[789]00|1000)$/.test(local.get('font-weight')?.value ?? '')
  const threshold = (size >= 24 || (bold && size >= 56 / 3)) ? 3 : 4.5
  if (ratio < threshold) {
    report(text, 'contrast', fg + ' on ' + bg + ' gives ' + ratio.toFixed(2) +
      ':1, below ' + threshold + ':1 for the assumed text size. Verify the painted colors and text size.')
  }
}
