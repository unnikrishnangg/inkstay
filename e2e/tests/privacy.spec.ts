import { expect, test } from '@playwright/test';
import { pdfWithMarker, SECRET_MARKER } from '../support/pdfs';

/**
 * The privacy promise as tests: if any of these fail, Inkstay is not keeping its word.
 */
test.describe('the file never leaves the device', () => {
  test('every request goes to our own origin, and none carries the file', async ({
    page,
    baseURL,
  }) => {
    const origin = ownOrigin(baseURL);
    const requests: { url: string; method: string; body: string }[] = [];
    page.on('request', (request) => {
      requests.push({
        url: request.url(),
        method: request.method(),
        body: request.postDataBuffer()?.toString('latin1') ?? '',
      });
    });

    await page.goto('/');
    await page.getByLabel('Choose a PDF').setInputFiles(await pdfWithMarker());
    await expect(page.getByRole('status')).toContainText('private.pdf');
    await expect(page.getByRole('status')).toContainText('US Letter');

    expect(requests.length).toBeGreaterThan(0);
    for (const request of requests) {
      const url = new URL(request.url);
      // data: and blob: URLs are local by definition; everything else must be our origin.
      if (url.protocol === 'data:' || url.protocol === 'blob:') continue;
      expect(url.origin, `request to ${request.url}`).toBe(origin);
      expect(request.method, `request to ${request.url}`).toBe('GET');
      expect(request.body).not.toContain(SECRET_MARKER);
      expect(request.url).not.toContain(SECRET_MARKER);
    }
  });

  test('the Content-Security-Policy blocks requests to other sites', async ({ page }) => {
    await page.goto('/');

    const policy = await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute('content');
    expect(policy).toContain("connect-src 'self'");
    expect(policy).toContain("default-src 'self'");

    // Even if a component tried to send data away, the browser refuses before any network I/O.
    const outcome = await page.evaluate(async () => {
      const violations: string[] = [];
      document.addEventListener('securitypolicyviolation', (e) =>
        violations.push(e.violatedDirective),
      );
      try {
        await fetch('https://example.com/collect', { method: 'POST', body: 'secret' });
        return { blocked: false, violations };
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 50));
        return { blocked: true, violations };
      }
    });
    expect(outcome.blocked).toBe(true);
    expect(outcome.violations).toContain('connect-src');
  });

  test('the policy is not violated and nothing errors while the app is used', async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text().slice(0, 200));
    });
    page.on('pageerror', (error) => problems.push(error.message));
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (event) => {
        console.error(`CSP violation: ${event.violatedDirective} ${event.blockedURI.slice(0, 80)}`);
      });
    });

    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    await page.getByLabel('Choose a PDF').setInputFiles(await pdfWithMarker());
    await expect(page.getByRole('status')).toContainText('US Letter');

    expect(problems).toEqual([]);
  });

  test('no third-party scripts, styles or fonts are loaded', async ({ page, baseURL }) => {
    const origin = ownOrigin(baseURL);
    await page.goto('/');
    const external = await page.evaluate(
      (own) =>
        performance
          .getEntriesByType('resource')
          .map((entry) => entry.name)
          .filter((name) => !name.startsWith(own) && !name.startsWith('data:')),
      origin,
    );
    expect(external).toEqual([]);
  });
});

function ownOrigin(baseURL: string | undefined): string {
  if (!baseURL) throw new Error('baseURL must be set in playwright.config.ts');
  return new URL(baseURL).origin;
}

test('the server sends the same policy as a header, covering workers too', async ({ request }) => {
  for (const path of ['/', '/tesseract/worker.min.js']) {
    const response = await request.get(path);
    const policy = response.headers()['content-security-policy'] ?? '';
    expect(policy, path).toContain("connect-src 'self'");
    expect(policy, path).toContain("frame-ancestors 'none'");
    // WebAssembly may be compiled, but JavaScript eval is never allowed.
    expect(policy, path).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(policy, path).not.toContain("'unsafe-eval'");
    expect(response.headers()['permissions-policy'], path).toContain('microphone=()');
    expect(response.headers()['cross-origin-resource-policy'], path).toBe('same-origin');
    expect(response.headers()['strict-transport-security'], path).toContain('max-age=');
  }
});

test('the page refuses to turn text into HTML or run scripts from elsewhere', async ({ page }) => {
  await page.goto('/');
  const policy = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content');
  expect(policy).toContain("require-trusted-types-for 'script'");

  const outcome = await page.evaluate(() => {
    const tries: Record<string, () => unknown> = {
      html: () => (document.createElement('div').innerHTML = '<img src=x onerror="alert(1)">'),
      script: () => (document.createElement('script').textContent = 'alert(1)'),
      // The policy that starts workers vouches only for this site's own files.
      elsewhere: () => policy()?.createScriptURL('https://example.com/worker.js'),
    };
    const policy = () =>
      (
        window as unknown as {
          trustedTypes?: { defaultPolicy?: { createScriptURL(url: string): unknown } };
        }
      ).trustedTypes?.defaultPolicy;
    if (!policy()?.createScriptURL('/assets/own.js')) return { own: 'refused' };
    return Object.fromEntries(
      Object.entries(tries).map(([name, attempt]) => {
        try {
          attempt();
          return [name, 'allowed'];
        } catch {
          return [name, 'refused'];
        }
      }),
    );
  });
  expect(outcome).toEqual({ html: 'refused', script: 'refused', elsewhere: 'refused' });
});
