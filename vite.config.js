import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: { host: true, port: 5173 },
  preview: { port: 4173, strictPort: true, allowedHosts: true },
  // 两个页面：根目录是现有版本，next/ 是重做的样板
  build: { target: 'esnext', rollupOptions: { input: { main: 'index.html', next: 'next/index.html' } } },
})
