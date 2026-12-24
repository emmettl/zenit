import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
export default defineConfig({
  base: './',
  plugins: [react()],
  worker: { format: 'es' },
  build: { target: 'es2022', assetsInlineLimit: 0, rolldownOptions: { input: { main: 'index.html', debris: 'after-the-collision/index.html', collision: 'how-a-debris-cloud-forms/index.html', constellation: 'how-a-constellation-takes-shape/index.html', tonight: 'tonight/index.html', dusk: 'from-dusk/index.html' } } },
  test: { include: ['src/**/*.test.ts'] },
})
