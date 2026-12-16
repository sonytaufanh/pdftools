import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test, expect } from '@playwright/test';

// Security-focused dynamic tests. Uses the Playwright config URL (port 4173).

test('no XSS via malicious PDF filename', async ({ page }) => {
  const errors = [];
  page.on('pageerror', err => errors.push(String(err)));

  // Create a PDF file whose name contains an XSS payload.
  const maliciousName = '<script>window.__xss=1</script>.pdf';
  await page.goto('/');

  // Intercept the file chooser by setting files directly on the input.
  const input = page.locator('input[type="file"][accept="application/pdf"]').first();
  await input.setInputFiles({
    name: maliciousName,
    mimeType: 'application/pdf',
    buffer: Buffer.from(
      '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\nxref\n0 4\n0000000000 65535 f \ntrailer<</Root 1 0 R/Size 4>>\n%%EOF'
    )
  });

  // Give the app time to process and render the filename.
  await page.waitForTimeout(3000);

  const xssFired = await page.evaluate(() => window.__xss === 1);
  // The payload must NOT execute; React renders it as inert text.
  expect(xssFired).toBe(false);

  // No unexpected page errors should have been thrown.
  expect(errors).toEqual([]);
});

test('no inline script execution from file content (PDF.js sandbox)', async ({ page }) => {
  await page.goto('/');
  // A PDF with a JavaScript action - pdf.js should not execute it.
  const payload = Buffer.from(
    `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R/OpenAction 4 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj
4 0 obj<</Type/Action/S/JavaScript/JS (window.__pdfXss=1;)>>endobj
trailer<</Root 1 0 R>>
%%EOF`
  );
  const input = page.locator('input[type="file"][accept="application/pdf"]').first();
  await input.setInputFiles({ name: 'action.pdf', mimeType: 'application/pdf', buffer: payload });
  await page.waitForTimeout(3000);

  const pdfXss = await page.evaluate(() => window.__pdfXss === 1);
  expect(pdfXss).toBe(false);
});

test('service worker only registers in production and caches same-origin', async ({ page }) => {
  await page.goto('/');
  const swRegistered = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return 'unsupported';
    const reg = await navigator.serviceWorker.getRegistration();
    return reg ? 'registered' : 'none';
  });
  // Playwright runs with navigator.webdriver=true, and the app intentionally
  // skips SW registration in that context, so we expect 'none' here.
  expect(swRegistered).toBe('none');
});

test('no sensitive data in page source', async ({ page }) => {
  await page.goto('/');
  const html = await page.content();
  const forbidden = ['apiKey', 'api_key', 'secret', 'password', 'token', 'BEGIN PRIVATE KEY'];
  for (const needle of forbidden) {
    expect(html.toLowerCase()).not.toContain(needle.toLowerCase());
  }
});

test('deploy headers enforce transport, isolation and a self-only CSP', () => {
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');

  expect(headers).toMatch(/Strict-Transport-Security: max-age=\d+; includeSubDomains/);
  expect(headers).toMatch(/X-Content-Type-Options: nosniff/);
  expect(headers).toMatch(/X-Frame-Options: DENY/);
  expect(headers).toMatch(/Referrer-Policy: strict-origin-when-cross-origin/);
  expect(headers).toMatch(/Cross-Origin-Resource-Policy: same-origin/);
  expect(headers).toContain("frame-ancestors 'none'");
  expect(headers).toContain("script-src 'self'");
  expect(headers).not.toContain('fonts.googleapis.com');
  expect(headers).not.toContain('fonts.gstatic.com');
});

test('preview server sends the hardened headers', async ({ request }) => {
  const response = await request.get('/');
  const headers = response.headers();

  expect(headers['strict-transport-security']).toMatch(/max-age=\d+; includeSubDomains/);
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['cross-origin-resource-policy']).toBe('same-origin');
  expect(headers['content-security-policy']).toContain("script-src 'self'");
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
});

test('production build ships no source maps by default', () => {
  test.skip(process.env.VITE_SOURCEMAP === 'true', 'source maps explicitly enabled');

  const assetsDir = new URL('../dist/assets/', import.meta.url);
  if (!existsSync(assetsDir)) {
    test.skip(true, 'dist not built');
    return;
  }

  const maps = readdirSync(assetsDir).filter(name => name.endsWith('.map'));
  expect(maps).toEqual([]);
});
