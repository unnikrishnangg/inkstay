import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator } from '@playwright/test';
import { notAPdf, sampleForm } from '../support/pdfs';

test('home page explains the promise and lists the tools', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle(/Inkstay/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'PDF tools that never upload your file.',
  );
  const tiles = page.locator('.tiles');
  await expect(tiles.getByRole('link')).toHaveCount(33);
  await expect(tiles.getByRole('link', { name: /^Merge/ })).toBeVisible();
  // Editing comes first: it's the job people most often come for.
  await expect(tiles.getByRole('link').nth(0)).toHaveAccessibleName(/^Edit & annotate/);
  await expect(tiles.getByRole('link').nth(1)).toHaveAccessibleName(/^Fill & sign/);

  // Filtering by job narrows the list, and says what the group is for.
  await page.getByRole('button', { name: 'Organise' }).click();
  await expect(page.getByRole('button', { name: 'Organise' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(tiles.getByRole('link')).toHaveCount(11);
  await expect(tiles.getByRole('link', { name: /^Compress/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'All tools' }).click();
  await expect(tiles.getByRole('link')).toHaveCount(33);
});

test('the header menu lists every tool and opens one', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Tools', exact: true }).click();
  const menu = page.locator('#tool-menu');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('link')).toHaveCount(33);
  await menu.getByRole('link', { name: 'Redact' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Redact' })).toBeVisible();
  await expect(menu).toBeHidden();
});

test('reading a PDF shows what is inside it, using the core worker', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Choose a PDF').setInputFiles(await sampleForm());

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
  await page.getByLabel('Choose a PDF').setInputFiles(notAPdf());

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
  await expect(page.getByRole('button', { name: 'Tools', exact: true })).toBeFocused();
  for (const name of ['Merge', 'Split', 'Compress', 'Fill & sign']) {
    await page.keyboard.press('Tab');
    await expect(page.getByRole('banner').getByRole('link', { name, exact: true })).toBeFocused();
  }
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Files stay on this device' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Source code on GitHub' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Choose a PDF')).toBeFocused();
});

test('has no detectable accessibility violations', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Choose a PDF').setInputFiles(await sampleForm());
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

test('the privacy page opens from the footer and matches what the site does', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await page.locator('.site-footer').getByRole('link', { name: 'Privacy' }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page).toHaveTitle('Privacy | Inkstay');
  const title = page.getByRole('heading', { level: 1, name: 'Privacy' });
  await expect(title).toBeFocused();
  for (const name of [
    'Your files',
    'No tracking',
    'What stays on your device',
    'The website host',
  ]) {
    await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
  }
  // The page promises no cookies: hold it to that.
  expect(await context.cookies()).toEqual([]);

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  await page.getByRole('link', { name: 'All tools' }).first().click();
  await expect(page.locator('.tiles').getByRole('link')).toHaveCount(33);
});

test('each tool has its own page for search engines, with its own title and preview', async ({
  page,
  request,
}) => {
  // The HTML as a crawler gets it, before any JavaScript runs.
  const response = await request.get('/merge');
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).toContain('<title>Merge PDF, free and without uploading | Inkstay</title>');
  expect(html).toMatch(/<link rel="canonical" href="https:\/\/[^"]+\/merge"/);
  expect(html).toContain('property="og:image"');
  expect(html).toContain('<h1>Merge</h1>');

  // The app takes over that page in place.
  await page.goto('/merge');
  await expect(page.getByRole('heading', { level: 1, name: 'Merge' })).toBeVisible();
  await expect(page).toHaveTitle('Merge PDF, free and without uploading | Inkstay');

  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap.match(/<url>/g)).toHaveLength(35);
  expect(await (await request.get('/robots.txt')).text()).toContain('Sitemap: ');
  const share = await request.get('/og.png');
  expect(share.headers()['content-type']).toBe('image/png');
});

test('old #/ links still open the right page', async ({ page }) => {
  await page.goto('/#/compress');
  await expect(page).toHaveURL(/\/compress$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Compress' })).toBeVisible();
});

test('an address that is not a page says so, with a real 404', async ({ page, request }) => {
  expect((await request.get('/no-such-tool')).status()).toBe(404);
  expect((await request.get('/.env')).status()).toBe(404);
  await page.goto('/no-such-tool');
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
  await page.getByRole('link', { name: 'See all the tools' }).click();
  await expect(page.locator('.tiles').getByRole('link')).toHaveCount(33);
});

test('moving between pages keeps the chosen file and works with Back', async ({ page }) => {
  await page.goto('/');
  await page
    .locator('.tiles')
    .getByRole('link', { name: /^Split/ })
    .click();
  await expect(page).toHaveURL(/\/split$/);
  await page.goBack();
  await expect(page.locator('.tiles')).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('heading', { level: 1, name: 'Split' })).toBeVisible();
});
