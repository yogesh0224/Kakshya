import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Only an explicitly requested production-build preview enforces the
// candidate policy. Vite development needs HMR and is not a CSP test.
function cspVerificationHeaders() {
  if (process.env.KAKSHYA_CSP_VERIFY !== '1') return undefined
  const headers = readFileSync(new URL('./public/_headers', import.meta.url), 'utf8')
  const lines = headers.split(/\r?\n/)
  const prefix = 'Content-Security-Policy-Report-Only:'
  const candidates = lines.map(line => line.trim()).filter(line => line.startsWith(prefix))
  if (candidates.length !== 1 || !candidates[0].slice(prefix.length).trim()) {
    throw new Error('Expected exactly one nonempty candidate CSP in public/_headers.')
  }
  return { 'Content-Security-Policy': candidates[0].slice(prefix.length).trim() }
}

export default defineConfig({
  plugins: [react()],
  preview: { headers: cspVerificationHeaders() },
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
})
