import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { pathIn, within } from './static.js';

type Image = { width: number; height: number; data: Buffer };
export interface PngCodec {
  new(options: { width: number; height: number }): Image;
  sync: { read(buffer: Buffer): Image; write(image: Image): Buffer };
}

export function difference(before: Image, after: Image, png: PngCodec) {
  if (before.width !== after.width || before.height !== after.height) {
    return { changed: true, message: 'Screenshot dimensions changed' };
  }
  const mask = new png({ width: after.width, height: after.height });
  let changedPixels = 0;
  let maxDelta = 0;
  for (let i = 0; i < after.data.length; i += 4) {
    if (before.data.readUInt32BE(i) === after.data.readUInt32BE(i)) continue;
    for (let channel = i; channel < i + 4; channel++) {
      maxDelta = Math.max(maxDelta, Math.abs(before.data[channel] - after.data[channel]));
    }
    mask.data.writeUInt32BE(0xdf125eff, i);
    changedPixels++;
  }
  // Chromium occasionally produces very slight raster noise around focus rings.
  const changed = changedPixels > 32 || maxDelta > 8;
  return {
    changed, changedPixels, maxDelta, mask: changed ? png.sync.write(mask) : undefined,
    message: changedPixels + ' changed pixels, maximum channel delta ' + maxDelta,
  };
}

const hash = (input: string | Buffer) => createHash('sha256').update(input).digest('hex');
const write = (file: string, data: Buffer | string) => writeFile(file, data, { flag: 'wx' });
const key = (id: string, width: number) => hash(id).slice(0, 20) + '-' + width;

export async function evidencePaths(root: string, build: string, capture?: string, baseline?: string) {
  if (capture === undefined) {
    if (baseline !== undefined) throw new Error('Baseline comparison also requires a new capture directory');
    return;
  }
  const destination = await pathIn(root, capture, 'new');
  const source = baseline === undefined ? undefined : await pathIn(root, baseline, 'directory');
  if (within(build, destination) || (source && (within(build, source) || within(source, destination)))) {
    throw new Error('Keep evidence outside the static build and captures outside the baseline');
  }
  return { destination, source };
}

export type Matrix = {
  engine: number; platform: string; chromium: string; ids: string[]; widths: number[];
  height: number; mode: 'storybook' | 'html'; journey?: string;
};

export async function evidence(paths: { destination: string; source?: string }, matrix: Matrix, png?: PngCodec) {
  const { destination, source } = paths;
  const images: Record<string, { id: string; width: number; sha256: string }> = {};
  const reference = new Map<string, string>();
  if (source) {
    const manifest = JSON.parse(await readFile(await pathIn(source, 'manifest.json', 'file'), 'utf8'));
    if (!isDeepStrictEqual(manifest?.matrix, matrix)) throw new Error('Baseline environment or case matrix differs');
    for (const id of matrix.ids) {
      for (const width of matrix.widths) {
        const name = key(id, width) + '.png';
        const file = await pathIn(source, name, 'file');
        const digest = hash(await readFile(file));
        const entry = manifest.images?.[name];
        if (entry?.sha256 !== digest || entry.id !== id || entry.width !== width) {
          throw new Error('Baseline image differs from manifest: ' + name);
        }
        reference.set(name, digest);
      }
    }
  }
  await mkdir(destination);
  return {
    async record(id: string, width: number, image: Buffer) {
      const name = key(id, width) + '.png';
      images[name] = { id, width, sha256: hash(image) };
      await write(join(destination, name), image);
      if (!source) return { name };
      if (!png) throw new Error('Visual comparison requires pngjs');
      const original = await readFile(await pathIn(source, name, 'file'));
      if (hash(original) !== reference.get(name)) throw new Error('Baseline changed during inspection');
      const diff = difference(png.sync.read(original), png.sync.read(image), png);
      if (diff.mask) await write(join(destination, key(id, width) + '.diff.png'), diff.mask);
      return { name, diff };
    },
    async finish() {
      // Failed or incomplete matrices do not become reusable baselines.
      if (Object.keys(images).length !== matrix.ids.length * matrix.widths.length) {
        throw new Error('Cannot finalize incomplete screenshots');
      }
      await write(join(destination, 'manifest.json'), JSON.stringify({ matrix, images }, null, 2) + '\n');
    },
  };
}
