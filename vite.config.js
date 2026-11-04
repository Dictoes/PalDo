import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { localStudyApi } from './scripts/localStudyApi.js'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    base: './',
    plugins: [react(), localStudyApi(env)],
    optimizeDeps: {
      exclude: ['pdfjs-dist']
    }
  }
})
