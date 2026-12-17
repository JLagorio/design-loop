import { createHash } from 'node:crypto'

// Cross-file comparisons need equality only. Keep fixed-size keys in memory
// so unique selectors, long JSX signatures and CSS values leave with the file.
export function fingerprint(value: string | readonly unknown[]) {
  return createHash('sha256').update(JSON.stringify(value)).digest('base64url')
}

// A substring retained by the JS engine can pin the entire source buffer.
// Copy small literals that must survive their batch into independent strings.
export const detached = (value: string) => Buffer.from(value).toString()
