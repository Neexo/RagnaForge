import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// No GitHub Pages o app fica em https://neexo.github.io/RagnaForge/, então o build e o preview usam
// esse subdiretório como base; o servidor de desenvolvimento e os testes continuam na raiz.
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/RagnaForge/' : '/',
  plugins: [react()],
  // versão do app e data do build (aparecem em "Sobre o RagnaForge")
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
  },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 120000,
  },
}));
