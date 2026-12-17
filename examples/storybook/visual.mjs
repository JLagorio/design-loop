import assert from 'node:assert/strict';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { basename, dirname, join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';
import { ids, viewports, withPreview } from './check.mjs';

// Compare decoded RGBA samples. Metadata or PNG compression changes do not affect the result.
async function difference(before, after, maskPath) {
  const a = PNG.sync.read(before);
  const b = PNG.sync.read(after);
  if (a.width !== b.width || a.height !== b.height) {
    return 'size changed from ' + a.width + 'x' + a.height + ' to ' + b.width + 'x' + b.height;
  }
  if (a.data.equals(b.data)) return null;
  const mask = new PNG({ width: a.width, height: a.height });
  let changed = 0;
  let maxDelta = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    if (a.data.readUInt32BE(i) === b.data.readUInt32BE(i)) continue;
    for (let channel = i; channel < i + 4; channel++) {
      maxDelta = Math.max(maxDelta, Math.abs(a.data[channel] - b.data[channel]));
    }
    mask.data.writeUInt32BE(0xdf125eff, i);
    changed++;
  }
  // Chromium occasionally rasterizes a handful of focus-ring edge pixels differently.
  // Bound both the area and intensity so a subtle color change across a whole surface fails.
  const detail = changed + ' changed pixels, max channel delta ' + maxDelta;
  if (changed <= 32 && maxDelta <= 8) {
    console.log('Within edge tolerance', basename(maskPath, '.diff.png'), detail);
    return null;
  }
  await writeFile(maskPath, PNG.sync.write(mask), { flag: 'wx' });
  return detail;
}

export async function snapshots({ open, environment }, mode, baseline, candidate) {
  const compare = mode === 'compare';
  assert(baseline && ((compare && candidate) || (mode === 'record' && candidate === undefined)),
    'Use record NEW_BASELINE or compare BASELINE NEW_CANDIDATE');
  const manifest = { environment, ids, viewports };
  const destination = compare ? candidate : baseline;
  const output = join(await realpath(dirname(destination)), basename(destination));
  const generated = await realpath(fileURLToPath(new URL('./storybook-static', import.meta.url)));
  assert(!output.startsWith(generated + sep), 'Keep evidence outside storybook-static');
  if (compare) {
    const source = await realpath(baseline);
    assert(!output.startsWith(source + sep), 'Keep candidates outside the baseline folder');
    const reference = JSON.parse(await readFile(join(source, 'manifest.json'), 'utf8'));
    assert.deepEqual(reference, manifest, 'Baseline environment or story matrix differs');
  }
  // An existing directory, even an empty one, is never a valid destination.
  await mkdir(output);
  const mismatches = [];
  for (const viewport of viewports) {
    for (const key of ids) {
      const name = key + '-' + viewport.width + 'x' + viewport.height;
      const page = await open(key, viewport);
      const image = await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide', scale: 'css' });
      await writeFile(join(output, name + '.png'), image, { flag: 'wx' });
      if (compare) {
        const original = await readFile(join(baseline, name + '.png'));
        const diff = await difference(original, image, join(output, name + '.diff.png'));
        if (diff) mismatches.push(name + ' ' + diff);
      }
    }
  }
  if (mismatches.length) throw new Error('Visual mismatch in ' + output + '\n' + mismatches.join('\n'));
  await writeFile(join(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  console.log(compare ? 'Matched' : 'Recorded', ids.length * viewports.length, 'screenshots in', output);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  assert(args.length === (args[0] === 'record' ? 2 : 3),
    'Use record NEW_BASELINE or compare BASELINE NEW_CANDIDATE');
  await withPreview(session => snapshots(session, ...args));
}
