import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { resolve, relative, sep } from 'node:path';

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react(), {
    name: 'local-game-themes',
    configureServer(server) {
      const root = resolve('theme');
      server.middlewares.use('/theme', (req, res, next) => {
        // JSON imported by application code must pass through Vite's module transform.
        if (new URL(req.url || '/', 'http://localhost').searchParams.has('import')) return next();
        let file: string;
        try { file = resolve(root, '.' + decodeURIComponent((req.url || '/').split('?')[0])); }
        catch { res.statusCode = 400; res.end(); return; }
        if (!file.startsWith(root + sep)) { res.statusCode = 403; res.end(); return; }
        try {
          if (!statSync(file).isFile()) return next();
          const ext = file.split('.').pop();
          res.setHeader('Content-Type', ext === 'png' ? 'image/png' : ext === 'ttf' ? 'font/ttf' : 'application/json');
          res.end(readFileSync(file));
        } catch { next(); }
      });
    },
    generateBundle() {
      const root = resolve('theme');
      const visit = (dir: string) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const file = resolve(dir, entry.name);
          if (entry.isDirectory()) visit(file);
          else if (/\.(png|ttf|json)$/.test(entry.name)) {
            this.emitFile({ type: 'asset', fileName: 'theme/' + relative(root, file).split(sep).join('/'), source: readFileSync(file) });
          }
        }
      };
      // Production bundle only embeds the neutral default theme (00000) so EXE size
      // stays compact; imported character themes are always loaded from disk at runtime.
      const defaultPack = resolve(root, '00000');
      if (existsSync(resolve(defaultPack, 'theme.json'))) {
        this.emitFile({ type: 'asset', fileName: 'theme/00000/theme.json', source: readFileSync(resolve(defaultPack, 'theme.json')) });
        for (const name of ['assets', 'derived']) {
          if (existsSync(resolve(defaultPack, name))) visit(resolve(defaultPack, name));
        }
      }
    },
  }],
  clearScreen: false,
  server: {
    port: 1430,
    strictPort: false,
    host: host || false,
    hmr: host
      ? {
          protocol: 'ws',
          host,
          port: 1431,
        }
      : undefined,
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  build: {
    target: 'es2020',
    sourcemap: false,
  },
});
