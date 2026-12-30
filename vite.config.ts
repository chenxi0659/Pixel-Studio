import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { verifyLibrary } from './src/library/verify.ts'
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    { name: 'verify-materials', buildStart: () => verifyLibrary() },
  ],
  server: { port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/**', '**/.tools/**'] } },
  test: { include: ['src/**/*.test.ts', 'tests/**/*.test.ts'] },
})
