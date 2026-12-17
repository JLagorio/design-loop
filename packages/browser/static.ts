import { lstat, readFile } from 'node:fs/promises';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { BrowserContext } from 'playwright-core';

export type Target = { id: string; file: string; hasPlay: boolean; sourceHint?:string };

export function within(parent: string, child: string): boolean {
  const path = relative(parent, child);
  return !isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep);
}

// Walk parents as well as the leaf. Neither requests nor evidence paths may traverse a symlink.
export async function pathIn(base: string, input: string, kind: 'file' | 'directory' | 'new'): Promise<string> {
  if (!input || isAbsolute(input) || input.includes('\0') || input.split(/[\\/]/).includes('..')) {
    throw new Error('Expected a relative path inside the project');
  }
  const path = resolve(base, input);
  if (!within(base, path) || path === base) throw new Error('Expected a path below the project root');
  let current = base;
  for (const segment of relative(base, path).split(sep)) {
    current = join(current, segment);
    if (current === path && kind === 'new') break; // mkdir without recursive creation will refuse existing paths.
    const stat = await lstat(current);
    if (stat.isSymbolicLink()) throw new Error('Symbolic links are not supported: ' + input);
    const file = current === path && kind === 'file';
    if (file ? !stat.isFile() || stat.nlink !== 1 : !stat.isDirectory()) {
      throw new Error('Unexpected file type: ' + input);
    }
  }
  return path;
}

function publicAsset(path: string): boolean {
  return !path.includes('\\') && path.split('/').every(part => part && !part.startsWith('.') && part.toLowerCase() !== 'node_modules');
}

export async function inventory(build: string, ids?: string[], html?: string): Promise<Target[]> {
  if (html !== undefined) {
    if (ids !== undefined) throw new Error('Use either an HTML page or Storybook IDs');
    if (!publicAsset(html) || !/\.html?$/i.test(html)) throw new Error('Expected a public HTML file in the build');
    await pathIn(build, html, 'file');
    return [{ id: html, file: html, hasPlay: false }];
  }
  await pathIn(build, 'iframe.html', 'file');
  const index = JSON.parse(await readFile(await pathIn(build, 'index.json', 'file'), 'utf8'));
  if (!index?.entries || typeof index.entries !== 'object' || Array.isArray(index.entries)) {
    throw new Error('Expected a Storybook index.json with an entries object');
  }
  const stories = new Map<string, Target>();
  for (const [key, value] of Object.entries(index.entries)) {
    const entry = value as { type?: string; subtype?: string; id?: string; tags?: unknown; importPath?:unknown } | null;
    if (entry?.type !== 'story' || (entry.subtype && entry.subtype !== 'story')) continue;
    if (entry.id !== key || !key || key.length > 512 || /[\x00-\x1f]/.test(key)) {
      throw new Error('Invalid Storybook index ID');
    }
    // A story import is a hint only. Never open a file named by the built index.
    const path=typeof entry.importPath==='string' ? entry.importPath.replace(/^\.\//,'') : '';
    const sourceHint=/^(?:[\w-]+\/)*[\w.-]+\.stor(?:y|ies)\.(?:[cm]?[jt]sx?|mdx|vue|svelte)$/i.test(path)
      && !path.split('/').some(part=>part.startsWith('.')||part==='node_modules') ? path : undefined;
    stories.set(key, { ...(sourceHint?{sourceHint}:{}), id: key, file: 'iframe.html', hasPlay: Array.isArray(entry.tags) && entry.tags.includes('play-fn') });
  }
  const requested = ids ?? [...stories.keys()].sort();
  if (!requested.length || new Set(requested).size !== requested.length) {
    throw new Error('Expected one or more unique Storybook story IDs');
  }
  return requested.map(id => {
    const target = stories.get(id);
    if (!target) throw new Error('Unknown Storybook story: ' + id);
    return target;
  });
}

const mime: Record<string, string> = {
  '.html': 'text/html', '.htm': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.png': 'image/png',
  '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.avif': 'image/avif', '.ico': 'image/x-icon', '.wasm': 'application/wasm', '.txt': 'text/plain',
  '.webmanifest': 'application/manifest+json', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.xml': 'application/xml',
};

// A synthetic origin makes module imports, fetch and history work without opening a port.
export const origin = 'http://127.0.0.1:4173';
export async function serve(context: BrowserContext, build: string, fail: (rule: string, message: string) => void) {
  await context.routeWebSocket('**/*', async socket => {
    fail('network.blocked', 'Blocked a WebSocket connection');
    await socket.close();
  });
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin || !['GET', 'HEAD'].includes(request.method())) {
      fail('network.blocked', 'Blocked a non-local or non-read request');
      return route.abort('blockedbyclient');
    }
    let path: string;
    let body: Buffer;
    try {
      path = decodeURIComponent(url.pathname.slice(1));
      if (!path || path.endsWith('/')) path += 'index.html';
      if (!publicAsset(path)) throw new Error('Private asset');
      body = await readFile(await pathIn(build, path, 'file'));
    } catch {
      fail('asset.missing', 'Missing or inaccessible static asset ' + url.pathname.slice(0, 200));
      return route.fulfill({ status: 404, body: '' });
    }
    await route.fulfill({
      status: 200, body: request.method() === 'HEAD' ? '' : body,
      contentType: mime[extname(path).toLowerCase()] ?? 'application/octet-stream',
      headers: { 'X-DNS-Prefetch-Control': 'off', 'Cache-Control': 'no-store' },
    });
  });
}
