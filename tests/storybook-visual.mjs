// Run after building examples/storybook. All changes are isolated to browser contexts.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditCard, withPreview } from '../examples/storybook/check.mjs';
import { snapshots } from '../examples/storybook/visual.mjs';

const work = await mkdtemp(join(tmpdir(), 'repair-visual-'));
const baseline = join(work, 'baseline');
const candidate = join(work, 'candidate');
const changed = join(work, 'changed');

try {
  await withPreview(async session => {
    const page = await session.open('ready');
    // Inject an unnamed interactive control in the actual card to exercise axe.
    await page.locator('article.repair').evaluate(card => card.append(document.createElement('button')));
    const report = await auditCard(page);
    assert(report.violations.some(item => item.rule === 'button-name'));
    console.log('PASS axe detects a button without an accessible name');

    await snapshots(session, 'record', baseline);
    const reference = join(baseline, 'ready-1280x800.png');
    const original = await readFile(reference);
    await assert.rejects(snapshots(session, 'record', baseline), { code: 'EEXIST' });
    await snapshots(session, 'compare', baseline, candidate);
    await assert.rejects(snapshots(session, 'compare', baseline, candidate), { code: 'EEXIST' });

    const altered = {
      ...session,
      async open(key, viewport) {
        const cardPage = await session.open(key, viewport);
        if (key === 'ready' && viewport.width === 1280) {
          await cardPage.addStyleTag({ content: '.repair header { background: hotpink }' });
        }
        if (key === 'undo' && viewport.width === 375) {
          // Exercise a different paint order for the same end state. Let the
          // modal paint, then confirm and undo in one frame. A partial redraw
          // used to leave stray pixels on the narrow card in this sequence.
          const restored = await cardPage.locator('article.repair').evaluate(async card => {
            const selected = card.querySelector('input:checked');
            card.querySelector('footer button').click();
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            if (!card.querySelector('dialog[open]')) return false;
            card.querySelector('dialog .confirm').click();
            if (card.querySelector('aside').hidden) return false;
            card.querySelector('aside button').click();
            return selected.checked && document.activeElement === selected;
          });
          assert(restored, 'Undo did not restore focus to the selected technician');
        }
        return cardPage;
      },
    };
    await assert.rejects(snapshots(altered, 'compare', baseline, changed),
      /Visual mismatch.*\nready-1280x800 [1-9]\d* changed pixels/);
    const diffs = (await readdir(changed)).filter(name => name.endsWith('.diff.png'));
    assert.deepEqual(diffs, ['ready-1280x800.diff.png']);
    assert(original.equals(await readFile(reference)), 'The reference screenshot changed');
    console.log('PASS detected the single changed view and preserved the original reference');
  });
} finally {
  await rm(work, { recursive: true, force: true });
}
