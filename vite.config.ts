import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig(({ mode }) => ({
  base: './',
  cacheDir: mode === 'facilitator' ? 'node_modules/.vite-facilitator' : undefined,
  plugins: [react()],
  build: { target: 'es2022', outDir: mode === 'facilitator' ? 'dist-facilitator' : 'dist' },
}))
