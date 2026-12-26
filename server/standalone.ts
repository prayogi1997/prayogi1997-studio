import { spawn } from 'node:child_process'
import { createReadStream, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import { createRenderHandler } from './renderApi.ts'

// Entry point of the portable app: serves the built files without Vite.
const API = '/api/render'
const PORT = Number(process.env.PORT) || 5173
const APP_URL = `http://localhost:${PORT}`
const WEB_FOLDER = path.join(import.meta.dirname, 'web')
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
}

// Only files listed here can be requested, so no address can reach other folders.
const files = new Map(
  readdirSync(WEB_FOLDER, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const file = path.join(entry.parentPath, entry.name)
      return ['/' + path.relative(WEB_FOLDER, file).replaceAll('\\', '/'), file]
    }),
)

function openBrowser() {
  if (process.argv.includes('--no-open')) return
  spawn('cmd', ['/c', 'start', '', APP_URL], { stdio: 'ignore', windowsHide: true })
}

async function isAlreadyRunning() {
  try {
    const response = await fetch(APP_URL + API, { signal: AbortSignal.timeout(3000) })
    return response.ok && response.headers.get('content-type') === 'application/json'
  } catch {
    return false
  }
}

const { middleware, discardJobs } = createRenderHandler()

const server = createServer((req, res) => {
  // A website could point its own domain at this computer. Answer only to our address.
  if (req.headers.host !== `localhost:${PORT}`) {
    res.writeHead(403).end()
    return
  }
  const url = new URL(req.url ?? '/', APP_URL)
  if (url.pathname === API || url.pathname.startsWith(`${API}/`)) {
    req.url = url.pathname.slice(API.length) || '/'
    middleware(req, res)
    return
  }
  const file = files.get(url.pathname === '/' ? '/index.html' : url.pathname)
  if (!file || req.method !== 'GET') {
    res.writeHead(404).end()
    return
  }
  res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream')
  // Names in /assets/ change with their content. index.html must always be fresh.
  const isHashed = url.pathname.startsWith('/assets/')
  res.setHeader('Cache-Control', isHashed ? 'max-age=31536000, immutable' : 'no-cache')
  createReadStream(file)
    .on('error', () => res.destroy())
    .pipe(res)
})

server.on('error', async (error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE' && (await isAlreadyRunning())) {
    console.log('Aplikasi sudah berjalan. Membuka browser...')
    openBrowser()
    return
  }
  console.error(
    error.code === 'EADDRINUSE'
      ? `Port ${PORT} sedang dipakai program lain. Tutup program itu, lalu coba lagi.`
      : `Aplikasi tidak bisa dibuka: ${error.message}`,
  )
  process.exitCode = 1
})

server.listen(PORT, 'localhost', () => {
  console.log(`Aplikasi berjalan di ${APP_URL}`)
  console.log('Biarkan jendela ini terbuka. Untuk berhenti, tutup jendela ini.')
  openBrowser()
})

// SIGHUP is what Windows sends when the console window is closed.
for (const signal of ['SIGINT', 'SIGHUP', 'SIGTERM'] as const) {
  process.on(signal, () => void discardJobs().finally(() => process.exit()))
}
