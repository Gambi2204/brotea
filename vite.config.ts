import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** Hace que Brotea se pueda instalar y escribe sw.js con la lista de archivos de esta compilación. */
const instalable = (): Plugin => ({
  name: 'instalable',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'link', injectTo: 'head', attrs: { rel: 'manifest', href: '/manifest.webmanifest' } },
    { tag: 'link', injectTo: 'head', attrs: { rel: 'apple-touch-icon', href: '/icono-recortable.png' } },
    { tag: 'meta', injectTo: 'head', attrs: { name: 'theme-color', content: '#ffffff', media: '(prefers-color-scheme: light)' } },
    { tag: 'meta', injectTo: 'head', attrs: { name: 'theme-color', content: '#101a1c', media: '(prefers-color-scheme: dark)' } },
  ],
  generateBundle: {
    order: 'post',
    handler(_, paquete) {
      const publicos = readdirSync('public').filter((f) => !f.startsWith('_'));
      const huella = createHash('sha256');
      for (const f of publicos) huella.update(f).update(readFileSync(`public/${f}`));
      for (const f of Object.values(paquete)) huella.update(f.fileName).update(f.type === 'chunk' ? f.code : f.source);
      const archivos = ['/', ...Object.keys(paquete).filter((f) => f !== 'index.html').map((f) => `/${f}`),
        ...publicos.map((f) => `/${f.replace(/\.html$/, '')}`)];
      const fuente = readFileSync('src/web/trabajador.js', 'utf8');
      this.emitFile({
        type: 'asset', fileName: 'sw.js',
        source: fuente.replace('__VERSION__', huella.update(fuente).digest('hex').slice(0, 12)).replace('__ARCHIVOS__', JSON.stringify(archivos)),
      });
    },
  },
});

// `--mode demo` genera una sola página que funciona sin servidor.
export default defineConfig(({ mode }) =>
  mode === 'demo'
    ? { plugins: [react(), viteSingleFile()], publicDir: false, build: { outDir: 'dist-demo', assetsInlineLimit: 10_000_000 } }
    : { plugins: [react(), instalable()], build: { target: 'es2023', assetsInlineLimit: 0 } },
);
