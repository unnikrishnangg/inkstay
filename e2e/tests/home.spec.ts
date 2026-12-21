import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator } from '@playwright/test';
import { notAPdf, sampleForm } from '../support/pdfs';

test('home page explains the promise and lists the tools', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle(/Inkstay/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'PDF tools that never upload your file.',
  );
  await expect(page.getByRole('heading', { level: 3, name: 'Organise' })).toBeVisible();
  await expect(page.getByText('Merge', { exact: true })).toBeVisible();
  await expect(page.getByText('Coming in 0.1').first()).toBeVisible();
});

test('reading a PDF shows what is inside it, using the core worker', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('choose a file').setInputFiles(await sampleForm());

  const status = page.getByRole('status');
  await expect(status).toContainText('sample-form.pdf');
  await expect(fact(status, 'Pages')).toHaveText('3');
  await expect(fact(status, 'Page size')).toHaveText('A4');
  await expect(fact(status, 'Form')).toHaveText('2 fillable fields');
  await expect(fact(status, 'Password')).toHaveText('None');
  await expect(fact(status, 'Rotated pages')).toHaveText('1 of 3');

  // The engine ran in a worker, off the main thread.
  expect(page.workers().length).toBe(1);
});

test('a file that is not a PDF gets a clear message', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('choose a file').setInputFiles(notAPdf());

  await expect(page.getByRole('status')).toContainText('That file isn’t a PDF');
});

test('drag and drop works', async ({ page }) => {
  await page.goto('/');
  const file = await sampleForm('dropped.pdf');

  const dataTransfer = await page.evaluateHandle(
    ({ bytes, name }) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(bytes)], name, { type: 'application/pdf' }));
      return transfer;
    },
    { bytes: [...file.buffer], name: file.name },
  );
  await page.locator('.drop__line').dispatchEvent('dragover', { dataTransfer });
  await page.locator('.drop__line').dispatchEvent('drop', { dataTransfer });

  await expect(page.getByRole('status')).toContainText('dropped.pdf');
  await expect(fact(page.getByRole('status'), 'Page size')).toHaveText('A4');
});

test('keyboard users can skip to the tools and reach the file picker', async ({ page }) => {
  await page.goto('/');

  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to tools' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();

  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Inkstay' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Files stay on this device' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('choose a file')).toBeFocused();
});

test('has no detectable accessibility violations', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('choose a file').setInputFiles(await sampleForm());
  await expect(page.getByRole('status')).toContainText('fillable fields');

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

test('has no accessibility violations in dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');

  const results = await new AxeBuilder({ page }).withTags(['wcag2aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

/** The value (<dd>) shown for a label (<dt>) in the file summary. */
function fact(scope: Locator, term: string): Locator {
  return scope
    .locator('.fact')
    .filter({ has: scope.page().getByText(term, { exact: true }) })
    .locator('dd');
}
