import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `--mode demo` genera una sola página que funciona sin servidor.
export default defineConfig(({ mode }) =>
  mode === 'demo'
    ? { plugins: [react(), viteSingleFile()], publicDir: false, build: { outDir: 'dist-demo', assetsInlineLimit: 10_000_000 } }
    : { plugins: [react()], build: { target: 'es2023', assetsInlineLimit: 0 } },
);
