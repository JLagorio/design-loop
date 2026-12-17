// Run from the checkout after building examples/storybook. Uses that example's pinned Playwright.
import assert from 'node:assert/strict';
import { withPreview } from '../examples/storybook/check.mjs';

await withPreview(async ({ open }) => {
  const page = await open('ready');
  const button = name => page.getByRole('button', { name, exact: true });
  const focused = locator => locator.evaluate(element => document.activeElement === element);
  const maya = page.getByRole('radio', { name: /Maya Chen/ });
  const sam = page.getByRole('radio', { name: /Sam Patel/ });
  const assign = button('Assign repair');
  const confirm = button('Confirm assignment');
  const undo = button('Undo assignment');

  await maya.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  assert(await focused(assign));
  await page.keyboard.press('Enter');
  assert(await focused(button('Cancel')));
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert(await focused(assign));
  assert(await maya.isChecked());
  assert(await page.getByText('4h free').isVisible());
  console.log('PASS keyboard review and Escape restore focus and draft');

  await sam.check();
  await assign.click();
  await confirm.click();
  assert(await focused(undo));
  assert(await page.getByText('Assigned to Sam Patel').isVisible());
  assert(await page.getByText('1h 30m reserved. 0m left this shift.').isVisible());
  await undo.click();
  assert(await focused(sam));
  assert(await sam.isChecked());
  assert(await page.getByText('1h 30m free').isVisible());
  assert.equal(await undo.count(), 0);
  console.log('PASS exact-capacity handoff and single reversal');

  const narrow = await open('error', { width: 320, height: 640 });
  const retry = narrow.getByRole('button', { name: 'Assign repair', exact: true });
  const draft = narrow.getByRole('radio', { name: /Maya Chen/ });
  assert(await narrow.getByRole('alert').isVisible());
  assert(await draft.isChecked());
  assert(await focused(retry));
  await retry.click();
  assert(await narrow.getByRole('dialog').evaluate(element => element.scrollWidth <= element.clientWidth));
  await narrow.getByRole('button', { name: 'Confirm assignment' }).click();
  assert.equal(await narrow.getByRole('alert').count(), 0);
  assert(await narrow.getByText('Assigned to Maya Chen').isVisible());
  assert(await narrow.getByText('1h 30m reserved. 2h 30m left this shift.').isVisible());
  await narrow.getByRole('button', { name: 'Undo assignment' }).click();
  assert(await narrow.getByText('4h free').isVisible());
  assert(await focused(draft));
  console.log('PASS narrow retry reserves once and undo releases once');
});
