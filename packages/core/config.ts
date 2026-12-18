import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { defaults } from '../discovery/source.js'
import { Ajv } from 'ajv'
import { parse } from 'smol-toml'
import schema from '../../schemas/config.schema.json' with { type: 'json' }

type Policy = {
  version: 1
  analysis?: { maxFiles?: number, maxBytes?: number }
  gate?: { failOn?: 'warning' | 'error' }
  browser?: { widths?: number[], timeoutMs?: number, axe?: boolean }
}
const validate = new Ajv({strict:true, ownProperties:true}).compile<Policy>(schema)

export function productRoot(input: string) {
  if (!input.trim()) throw Error('Choose a canonical product directory without links')
  const resolved = resolve(input)
  if (!lstatSync(resolved).isDirectory())
    throw Error('Choose a canonical product directory without links')
  return realpathSync(resolved)
}

export function policy(root: string) {
  const folder = join(root, '.design-loop')
  const dir = lstatSync(folder, {throwIfNoEntry:false})
  let config: Policy = {version:1}
  if (dir) {
    if (!dir.isDirectory()) throw Error('Expected a local .design-loop directory without links')
    const path = join(folder, 'config.toml')
    const info = lstatSync(path, {throwIfNoEntry:false})
    if (info) {
      if (!info.isFile() || info.nlink !== 1 || info.size > 32 * 1024)
        throw Error('Choose a local config.toml file up to 32 KiB')
      let data: unknown
      try { data = parse(readFileSync(path, 'utf8')) }
      catch { throw Error('Malformed .design-loop/config.toml') }
      if (data && typeof data === 'object' && Object.values(data).some(value => value instanceof Date))
        throw Error('Invalid .design-loop/config.toml. Use a settings table.')
      if (!validate(data)) {
        const error = validate.errors![0]
        throw Error('Invalid .design-loop/config.toml ' + error.instancePath + ' ' + error.message)
      }
      config = data
    }
  }
  return {
    version:1, maxFiles:config.analysis?.maxFiles ?? defaults.maxFiles, maxBytes:config.analysis?.maxBytes ?? defaults.maxBytes, failOn:config.gate?.failOn ?? 'warning',
    browser:{widths:[375,1280], timeoutMs:15000, axe:false, ...config.browser}
  }
}
