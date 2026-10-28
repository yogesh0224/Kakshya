#!/usr/bin/env node
// Local-only Vite/Django diagnostics. Never sends browser cookies or user data.
import { performance } from 'node:perf_hooks'
import { createConnection } from 'node:net'

const requestedOrigin = process.env.KAKSHYA_ORIGIN?.replace(/\/+$/, '')
const defaultHosts = ['127.0.0.1', 'localhost', '[::1]']
const defaultPorts = [5173, 5174, 5175, 5176, 5177, 5178]

function errorDetails(error) {
  const cause = error?.cause || error
  const causes = cause?.errors?.length ? cause.errors : [cause]
  const details = causes.map((item) => [item?.code, item?.address, item?.port].filter(Boolean).join(' '))
  return (error?.message || error?.name || 'Request failed') +
    (details.filter(Boolean).length ? ': ' + [...new Set(details.filter(Boolean))].join('; ') : '')
}

// Check the TCP listener first; a short HTTP timeout can falsely label
// slow, cold Vite startup as a missing server.
async function probe(origin) {
  return new Promise((resolve) => {
    const url = new URL(origin)
    const started = performance.now()
    const socket = createConnection({
      host: url.hostname.startsWith('[') ? url.hostname.slice(1, -1) : url.hostname,
      port: Number(url.port || 80),
    })
    let finished = false
    const complete = (ok, detail = '') => {
      if (finished) return
      finished = true
      socket.destroy()
      resolve({ origin, ok, detail, tcpMs: Math.round(performance.now() - started) })
    }
    socket.setTimeout(3000)
    socket.once('connect', () => complete(true))
    socket.once('timeout', () => complete(false, 'TCP handshake timed out after 3000ms'))
    socket.once('error', (error) => complete(false, errorDetails(error)))
  })
}

async function findViteServer() {
  const candidates = requestedOrigin
    ? [requestedOrigin]
    : defaultPorts.flatMap((port) => defaultHosts.map((host) => 'http://' + host + ':' + port))
  const results = await Promise.all(candidates.map(probe))
  const good = results.find((result) => result.ok)
  return { origin: good?.origin || null, results }
}

const checks = [
  ['/', 'HTML document'],
  ['/src/main.jsx', 'React entry'],
  ['/src/App.jsx', 'Root router'],
  ['/src/PublicApp.jsx', 'Public route module'],
  ['/src/pages/PublicLandingPage.jsx', 'Public landing page'],
  ['/src/PrivateApp.jsx', 'Private route module'],
  ['/src/pages/WorkspaceHome.jsx', 'Workspace home'],
  ['/src/index.css', 'CSS and Tailwind'],
  ['/api/auth/me/', 'Anonymous Django auth (401 is normal)'],
]

async function check(origin, path, label) {
  const start = performance.now()
  const controller = new AbortController()
  // Allow longer than the reported one-minute cold-load delay.
  const timeoutMs = Number(process.env.KAKSHYA_TIMEOUT_MS) || 75000
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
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
    return {
      label, path, error: controller.signal.aborted
        ? 'HTTP response timed out after ' + timeoutMs + ' ms'
        : errorDetails(error),
      totalMs: Math.round(performance.now() - start),
    }
  } finally {
    clearTimeout(timeout)
  }
}

async function run(origin, pass) {
  console.log('\n' + pass)
  let failures = 0
  let htmlFailed = false
  for (const [path, label] of checks) {
    const result = await check(origin, path, label)
    if (result.error) {
      failures += 1
      console.log('FAILED   ' + label + ' [' + path + ']: ' + result.error)
    } else {
      console.log(
        String(result.totalMs).padStart(6) + ' ms | HTTP ' +
        String(result.status).padEnd(3) + ' | first byte ' +
        String(result.firstByteMs).padStart(6) + ' ms | ' +
        label + ' [' + path + ']',
      )
    }
    if (path === '/' && result.error) {
      htmlFailed = true
      console.log('Stopping after failed HTML: this port accepts TCP but HTTP is not responding.')
      break
    }
  }
  return { failures, htmlFailed }
}

console.log('Kakshya localhost startup diagnostic (no cookies sent)')
console.log('Checking TCP listeners on localhost ports 5173–5178 (no HTTP compilation)...')
const { origin, results } = await findViteServer()
if (!origin) {
  console.error('\nERROR: No TCP listener was found on the checked ports.')
  console.error('Check the Vite terminal: a failed request is not a loading-speed measurement.')
  for (const result of results.filter((item) => item.origin.endsWith(':5173'))) {
    console.error('  ' + result.origin + ': ' + result.detail)
  }
  console.error('\nStart Vite in a separate terminal: npm run dev')
  console.error('Read the Local URL printed by Vite; it may use a different port.')
  console.error('Then run the diagnostic again, specifying the exact address if needed:')
  console.error('  set "KAKSHYA_ORIGIN=http://localhost:5174" && npm run diagnose:startup')
  process.exitCode = 1
} else {
  console.log('TCP port open: ' + origin + ' (handshake ' + results.find((item) => item.origin === origin)?.tcpMs + ' ms)')
  console.log('TCP connectivity does not guarantee Vite HTTP responsiveness; measuring that next.')
  if (requestedOrigin && requestedOrigin !== origin) console.log('Requested ' + requestedOrigin)
  console.log('A failed fetch is reported as FAILED, not as a fast response.')
  const cold = await run(origin, 'Pass 1: initial requests')
  const warm = cold.htmlFailed ? null : await run(origin, 'Pass 2: repeated requests')
  if (cold.failures || warm?.failures) process.exitCode = 1
  console.log('\nThis tests individual server requests, not complete browser loading.')
  console.log('If these requests are fast but the browser needs 60+ seconds,')
  console.log('inspect Chrome DevTools > Network > All > sort by Duration.')
  console.log('For a signed-in /app page, check /api/auth/me/ inside the browser:')
  console.log('this script sends no session cookie, so its anonymous result cannot')
  console.log('diagnose the authenticated session timing.')
}
