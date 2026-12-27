import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));

/** After the build: dist/precache.json = the shell and the model (the SW reads it on install). OCR and pdf.js data are cached on first use (Q5), so a first visit does not download ~33 MB nobody may need. */
const LAZY = /^\/(?:tesseract|pdfjs)\//;
const precache = (): Plugin => ({
  name: 'precache-manifest',
  apply: 'build',
  closeBundle() {
    const dist = 'dist';
    const files = walk(dist).map((f) => '/' + relative(dist, f).split('\\').join('/'))
      .filter((f) => !['/sw.js', '/_headers', '/_redirects', '/precache.json'].includes(f) && !LAZY.test(f)).sort();
    const h = createHash('sha256');
    for (const f of files) h.update(f).update(readFileSync(join(dist, f)));
    writeFileSync(join(dist, 'precache.json'), JSON.stringify({ version: h.digest('hex').slice(0, 12), files: ['/', ...files] }));
  },
});

/** `vite preview` ignores Workers' `_headers`; serve the same file so e2e sees the real CSP (M1-AC-28). */
const previewHeaders = (): Plugin => ({
  name: 'preview-headers',
  configurePreviewServer(server) {
    const rules = readFileSync('dist/_headers', 'utf8').split(/\n(?=\S)/).map((b) => {
      const [path, ...lines] = b.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#'));
      return { path: path!.trim(), headers: lines.map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()] as [string, string]) };
    });
    server.middlewares.use((req, res, next) => {
      const url = (req.url ?? '/').split('?')[0]!;
      for (const r of rules) if (r.path === '/*' || r.path === url || (r.path.endsWith('/*') && url.startsWith(r.path.slice(0, -1)))) for (const [k, v] of r.headers) res.setHeader(k, v);
      next();
    });
  },
});

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

export default defineConfig({
  define: { __VERSION__: JSON.stringify(version) },
  plugins: [precache(), previewHeaders()],
  build: {
    target: 'es2023',
    outDir: 'dist',
    rollupOptions: {
      external: [/^onnxruntime-web/],
      input: { index: 'index.html', sw: 'src/sw.ts' },
      output: { entryFileNames: (c) => (c.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js') },
    },
  },
  // the builtin engine is used; the optional onnxruntime engine (14 MB wasm, ADR: rejected) must not be bundled
  worker: { format: 'es', rollupOptions: { external: [/^onnxruntime-web/] } },
});
