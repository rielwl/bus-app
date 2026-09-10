import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The production bundle is served from https://rielwl.github.io/busApp/, so assets
// need that prefix. Dev and preview stay at the root.
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/busApp/' : '/',
  plugins: [react()],
  server: { port: 5173 },
}));
