import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

// Parse the CSP from public/_headers so the test cannot drift from production
// configuration, then apply it as a response header to verify it neither breaks
// the app nor allows inline script execution.
const HEADERS_FILE = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
const CSP = HEADERS_FILE.match(/^\s*Content-Security-Policy:\s*(.+)$/m)?.[1]?.trim();

if (!CSP) {
  throw new Error('Content-Security-Policy not found in public/_headers');
}

async function applyCsp(page) {
  await page.route('**/*', async route => {
    const request = route.request();
    if (request.resourceType() !== 'document') {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    const headers = {
      ...response.headers(),
      'Content-Security-Policy': CSP
    };
    await route.fulfill({ response, headers });
  });
}

test('CSP from _headers does not break the app', async ({ page }) => {
  const violations = [];
  page.on('console', msg => {
    const text = msg.text();
    if (/Content Security Policy|Refused to|violates/i.test(text)) violations.push(text);
  });

  await applyCsp(page);
  await page.goto('/');
  await page.waitForTimeout(2000);

  // The app shell must still render correctly under the CSP.
  await expect(page.locator('.app-shell')).toBeVisible();
  await expect(page.locator('.topbar-title')).toHaveText('Modernland');
  await expect(page.getByRole('link', { name: 'Alat PDF' })).toBeVisible();

  // The production CSP must not block anything the app legitimately loads
  // (bundled assets, pdf.js worker, inline JSON-LD data block, etc.).
  expect(violations).toEqual([]);
});

test('CSP blocks injected inline executable script', async ({ page }) => {
  await page.addInitScript(() => {
    window.__inlineRan = false;
  });

  await applyCsp(page);
  await page.goto('/');
  await page.waitForTimeout(1000);

  // Attempt an inline script injection after the page has loaded.
  await page.evaluate(() => {
    const s = document.createElement('script');
    s.textContent = 'window.__inlineRan = true;';
    document.body.appendChild(s);
  });
  await page.waitForTimeout(500);

  const inlineRan = await page.evaluate(() => window.__inlineRan === true);
  expect(inlineRan).toBe(false);
});
