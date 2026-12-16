import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const packageJson = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'));

const SITE_URL = (process.env.VITE_SITE_URL || 'https://pdftools.example.com').replace(/\/$/, '');

const PREVIEW_ALLOWED_HOSTS = (process.env.VITE_PREVIEW_ALLOWED_HOSTS || '127.0.0.1,localhost')
  .split(',')
  .map(host => host.trim())
  .filter(Boolean);

const ENABLE_SOURCEMAP = process.env.VITE_SOURCEMAP === 'true';

function sitemapPlugin() {
  return {
    name: 'pdftools-sitemap',
    apply: 'build',
    generateBundle() {
      const xml = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        `  <url><loc>${SITE_URL}/</loc></url>`,
        '</urlset>',
        ''
      ].join('\n');
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: xml });
    }
  };
}

/**
 * Parses the subset of the Netlify/Cloudflare `_headers` format this project
 * uses: a path pattern followed by indented `Name: value` pairs.
 */
function parseHeaderRules(source) {
  const rules = [];
  let currentRule = null;

  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (!/^\s/.test(line)) {
      currentRule = { pattern: trimmed, headers: {} };
      rules.push(currentRule);
      continue;
    }

    if (!currentRule) continue;
    const separator = trimmed.indexOf(':');
    if (separator === -1) continue;

    const name = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();
    if (name) currentRule.headers[name] = value;
  }

  return rules;
}

function matchesHeaderPattern(pathname, pattern) {
  if (pattern === '/*' || pattern === '*') return true;
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`).test(pathname);
}

function getErrorEndpointOrigin() {
  const endpoint = process.env.VITE_ERROR_ENDPOINT;
  if (!endpoint) return null;
  try {
    return new URL(endpoint).origin;
  } catch {
    console.warn(`[PDFTools] Ignoring invalid VITE_ERROR_ENDPOINT: ${endpoint}`);
    return null;
  }
}

function withErrorOrigin(csp, origin) {
  if (!origin || csp.includes(origin)) return csp;
  return csp.replace(/connect-src ([^;]+)/, `connect-src $1 ${origin}`);
}

/**
 * `vite preview` does not read `public/_headers` (that is a host-specific
 * convention), so apply the same rules here. This keeps local preview and the
 * Playwright E2E suite representative of production security headers.
 */
function securityHeadersPlugin() {
  return {
    name: 'pdftools-security-headers',
    apply: 'serve',
    configurePreviewServer(server) {
      const rules = parseHeaderRules(
        readFileSync(new URL('./public/_headers', import.meta.url), 'utf-8')
      );
      const errorOrigin = getErrorEndpointOrigin();

      server.middlewares.use((req, res, next) => {
        const pathname = (req.url || '/').split('?')[0];
        for (const rule of rules) {
          if (!matchesHeaderPattern(pathname, rule.pattern)) continue;
          for (const [name, value] of Object.entries(rule.headers)) {
            const headerValue =
              name.toLowerCase() === 'content-security-policy'
                ? withErrorOrigin(value, errorOrigin)
                : value;
            res.setHeader(name, headerValue);
          }
        }
        next();
      });
    }
  };
}

/**
 * When an external error-reporting endpoint is compiled into the build, add its
 * origin to `connect-src` in the generated `dist/_headers`. Without this the
 * strict CSP silently blocks `navigator.sendBeacon`.
 */
function errorEndpointCspPlugin() {
  return {
    name: 'pdftools-error-endpoint-csp',
    apply: 'build',
    closeBundle() {
      const origin = getErrorEndpointOrigin();
      if (!origin) return;

      const headersPath = new URL('./dist/_headers', import.meta.url);
      if (!existsSync(headersPath)) return;

      const source = readFileSync(headersPath, 'utf-8');
      const updated = withErrorOrigin(source, origin);
      if (updated === source) return;

      writeFileSync(headersPath, updated, 'utf-8');
    }
  };
}

export default defineConfig({
  plugins: [react(), sitemapPlugin(), securityHeadersPlugin(), errorEndpointCspPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString())
  },
  preview: {
    allowedHosts: PREVIEW_ALLOWED_HOSTS
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.js',
    css: false,
    include: ['src/**/*.{test,spec}.{js,jsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/lib/**/*.{js,ts}', 'src/config/**/*.js'],
      exclude: ['src/lib/**/__tests__/**'],
      thresholds: {
        lines: 55,
        functions: 55,
        statements: 55,
        branches: 45
      }
    }
  },
  build: {
    target: 'es2020',
    sourcemap: ENABLE_SOURCEMAP ? 'hidden' : false,
    chunkSizeWarningLimit: 1400,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('pdfjs-dist') || id.includes('pdf-lib')) return 'pdf-vendor';
          if (id.includes('heic2any')) return 'media-vendor';
          if (id.includes('jszip')) return 'file-vendor';
          if (id.includes('react') || id.includes('react-router') || id.includes('scheduler'))
            return 'react-vendor';
          return undefined;
        }
      }
    }
  }
});
