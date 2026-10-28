#!/usr/bin/env node
// Dependency-free local diagnostics. Does not send cookies or user data.
import { performance } from 'node:perf_hooks'

const origin = process.env.KAKSHYA_ORIGIN || 'http://127.0.0.1:5173'
const paths = [
  ['/', 'HTML'],
  ['/src/main.jsx', 'React entry'],
  ['/src/App.jsx', 'Root router'],
  ['/src/PublicApp.jsx', 'Public routes'],
  ['/src/pages/PublicLandingPage.jsx', 'Landing page'],
  ['/src/index.css', 'CSS and Tailwind'],
  ['/api/auth/me/', 'Django auth (anonymous; 401 is expected)'],
]

async function check(path, label) {
  const start = performance.now()
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 15000)
  try {
    const response = await fetch(new URL(path, origin), {
      headers: { 'Cache-Control': 'no-cache' },
      signal: controller.signal,
    })
    const firstByteMs = Math.round(performance.now() - start)
    const bytes = (await response.arrayBuffer()).byteLength
    return {
      label, path, status: response.status,
      firstByteMs, totalMs: Math.round(performance.now() - start), bytes,
    }
  } catch (error) {
    return { label, path, error: error?.name || 'NetworkError', totalMs: Math.round(performance.now() - start) }
  } finally {
    clearTimeout(timeout)
  }
}

async function run(pass) {
  console.log('\n' + pass)
  const results = []
  for (const [path, label] of paths) {
    const result = await check(path, label)
    results.push(result)
    const status = result.error || result.status
    const ms = String(result.totalMs).padStart(6)
    console.log(ms + ' ms  ' + String(status).padEnd(15) + ' ' + label + ' [' + path + ']')
  }
  return results
}

console.log('Kakshya localhost startup diagnostic')
console.log('Origin: ' + origin + ' (no cookies sent)')
console.log('Keep Vite and Django running in separate terminals.')
console.log('Pass 1 may trigger Vite cold module compilation.')
await run('Pass 1: first requests')
await run('Pass 2: warm requests')
console.log('\nIf all endpoints are fast but the browser takes 60+ seconds,')
console.log('open Chrome DevTools > Network > All and inspect the longest requests.')
console.log('For a private /app page, check the signed-in /api/auth/me/ timing')
console.log('in browser Network; this anonymous diagnostic cannot test your session.')
