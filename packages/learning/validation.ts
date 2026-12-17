import { createHash } from 'node:crypto'

export const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
export const normalized = (value: string) => value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')
export const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
export type Row = Record<string, unknown>

export function ensure(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}

export function row(value: unknown, label: string): Row {
  ensure(value && typeof value === 'object' && !Array.isArray(value), 'Expected object for ' + label)
  return value as Row
}

export function text(value: unknown, label: string) {
  ensure(typeof value === 'string' && value.trim() && !/^(todo|tbd|unknown|placeholder)$/i.test(value.trim()),
    'Expected text for ' + label)
  return value.trim()
}

export function slug(value: unknown) {
  ensure(typeof value === 'string' && /^[a-z][a-z0-9-]{0,79}$/.test(value), 'Invalid record ID')
  return value
}

export function flag(value: unknown, label: string) {
  ensure(typeof value === 'boolean', 'Expected boolean for ' + label)
  return value
}

export function list(value: unknown, label: string, allowEmpty = false): unknown[] {
  ensure(Array.isArray(value) && (allowEmpty || value.length), 'Expected array for ' + label)
  return value
}

export function rows(value: unknown, label: string, allowEmpty = false) {
  return list(value, label, allowEmpty).map(item => row(item, label))
}

export function unique(values: string[], label: string) {
  ensure(new Set(values.map(normalized)).size === values.length, 'Duplicate ' + label)
  return values
}
