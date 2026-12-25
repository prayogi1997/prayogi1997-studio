// Builds the website for phones and tablets, as a ZIP to upload to a host such as Cloudflare Pages.
import { execFileSync } from 'node:child_process'
import { readdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { build } from 'vite'

const root = path.resolve(import.meta.dirname, '..')
const folder = path.join(root, 'release', 'website')
const zip = path.join(root, 'release', 'Website Image to Vector.zip')

rmSync(zip, { force: true })
await build({ root, mode: 'web', logLevel: 'warn', build: { emptyOutDir: true } })
if (process.platform === 'win32') {
  // Windows' own tar writes ZIP files. A plain `tar` could be another program.
  const tar = path.join(process.env.SystemRoot, 'System32', 'tar.exe')
  execFileSync(tar, ['-a', '-c', '-f', zip, '-C', folder, ...readdirSync(folder)])
  console.log(zip)
}
console.log(folder)
