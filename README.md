# PDFTools

Browser-based PDF and image utilities for public use. Files are processed locally in the browser for common workflows such as:

- Rotate, reorder, split, merge, and watermark PDF pages
- Merge PDF and image files into one PDF
- Compress PDF files
- Convert PDF pages to JPG or PNG
- Convert multiple images into a PDF

## Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
npm run preview
```

## Quality Checks

```bash
npm run lint          # ESLint (JS/TS)
npm run typecheck     # tsc --noEmit
npm run format        # Prettier (write)
npm run format:check  # verify formatting
npm run test          # Vitest (unit tests)
npm run test:coverage # Vitest + coverage thresholds
npm run test:e2e      # builds, then runs Playwright tests
npm run build         # production bundle
```

Playwright needs browsers once: `npm run test:e2e:install`. To use an already
installed Chrome instead, set `PW_CHANNEL=chrome` when running the tests.

## Production Notes

- Documents are processed client-side; no file is uploaded to a server.
- Route chunks are lazy-loaded. The first paint only ships the shell, then each
  module loads its own chunk on demand.
- Errors are contained by an app-level and per-module error boundary; uncaught
  errors and rejections are logged via the global handlers in
  `src/lib/errorReporting.js`.
- Sessions with unsaved work trigger a `beforeunload` warning and are stored in
  IndexedDB, so PDF Tools, Merge, and Image-to-PDF sessions survive a reload.
  Closing a document clears its saved session.
- Long-running pdf.js renders are cancelled through `AbortController` when a
  preview is replaced or a modal closes.
- Errors are reported with a build version and, when `VITE_ERROR_ENDPOINT` is
  set, sent via `navigator.sendBeacon`. If the endpoint is cross-origin, the
  build and preview automatically add its origin to the CSP `connect-src`
  directive. The footer shows the build version and lets users clear all
  sessions saved in the browser via the `Hapus riwayat` button.
- Card reordering is keyboard-accessible through the move controls on each card,
  and animations respect `prefers-reduced-motion`.
- `public/_headers` ships security headers (strict CSP, HSTS, COOP, CORP,
  clickjacking and MIME protections) and asset cache rules. It is read by hosts
  such as Netlify and Cloudflare Pages; replicate the same headers when
  deploying to Nginx, Apache, S3/CloudFront, or another static host.
  `public/robots.txt` is included as well.
- Sourcemaps are disabled in production builds by default. Set
  `VITE_SOURCEMAP=true` when hidden maps are needed for error tracking, and
  keep the `/assets/*.map` no-index rule (or upload maps to the error tracker
  instead of serving them).
- Fonts use the system font stack, so the app makes no third-party font
  requests. `index.html` no longer preconnects to Google Fonts.
- Preview servers only accept `127.0.0.1` and `localhost` by default. Set
  `VITE_PREVIEW_ALLOWED_HOSTS=host1,host2` only when a preview is intentionally
  exposed through a trusted tunnel.
- A web app manifest and a small service worker (`public/sw.js`, registered in
  production only) make the app installable and offline-capable for the shell.
- Feature highlights: watermarks can be positioned; PDF-to-image supports page
  ranges at a fixed high-resolution (scale 3 ≈ 216 DPI); image-to-PDF uses A4
  templates (auto, portrait, landscape) at the highest quality; compression
  offers three quality presets with estimated output sizes; merging shows a
  review step before download; and a User Guide explains each tool.
- PDF Tools edits pages without leaving the browser: drag-to-reorder, rotate,
  crop, and white-out regions from the preview modal, with a 50-step undo/redo
  stack (`src/lib/pageHistory.ts`) bound to Ctrl+Z / Ctrl+Y. Edit rectangles are
  stored normalized against the unrotated page (`src/lib/pageGeometry.ts`) and
  applied on both export paths (`src/lib/pageEdits.ts`).
- The pure modules under `src/lib` are TypeScript; React pages/components remain
  JSX. Run `npm run typecheck` after changes.
- `sitemap.xml` is generated at build time from `VITE_SITE_URL`
  (defaults to `https://pdftools.example.com`).
- pdf.js v6 removed `PDFDocumentProxy.destroy()`; teardown goes through
  `destroyPdfProxy()` (`src/lib/pdfjs.ts`), which uses the loading task.
- CI (`.github/workflows/ci.yml`) runs dependency audit, lint, format check,
  typecheck, unit tests with coverage, build, and Playwright end-to-end tests on
  every push and pull request.
- Keep dependencies patched: `npm audit` should report zero vulnerabilities.

The app is a static Vite build, so the generated `dist/` folder can be deployed to any static host such as Cloudflare Pages, Netlify, Vercel, GitHub Pages, or a regular web server.

## Privacy Note

The core document processing runs client-side in the browser. A normal static deployment does not need a backend to receive uploaded files.
