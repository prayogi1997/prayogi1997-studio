// Builds a folder and ZIP that run on Windows without installing Node.js.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { build } from 'vite'

if (process.platform !== 'win32' || process.arch !== 'x64') {
  throw new Error('The portable version can only be built on 64-bit Windows.')
}

const NAME = 'Prayogi1997 Html to Video Motion'
const root = path.resolve(import.meta.dirname, '..')
const release = path.join(root, 'release')
const folder = path.join(release, NAME)
const app = path.join(folder, 'app')
const zip = path.join(release, `${NAME}.zip`)

rmSync(folder, { recursive: true, force: true })
rmSync(zip, { force: true })
mkdirSync(app, { recursive: true })

await build({ root, logLevel: 'warn', build: { outDir: path.join(app, 'web') } })
await build({
  root,
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  build: {
    ssr: 'server/standalone.ts',
    outDir: app,
    emptyOutDir: false,
    rollupOptions: { output: { entryFileNames: 'server.mjs' } },
  },
})

// The server leaves these two outside its bundle because they locate their own files.
const modules = path.join(root, 'node_modules')
for (const name of ['playwright-core', 'ffmpeg-static']) {
  const from = path.join(modules, name)
  cpSync(from, path.join(app, 'node_modules', name), { recursive: true })
}
cpSync(process.execPath, path.join(app, 'node.exe'))
cpSync(path.join(root, 'portable'), folder, { recursive: true })
cpSync(path.join(folder, 'LICENSE-node.txt'), path.join(app, 'LICENSE-node.txt'))
rmSync(path.join(folder, 'LICENSE-node.txt'))

// One file with the pictures inside, so it can also be sent on its own.
const tutorial = readFileSync(path.join(root, 'public', 'tutorial', 'index.html'), 'utf8').replace(
  /src="([\w-]+)\.(png|jpg)"/g,
  (_, name, type) => {
    const data = readFileSync(path.join(root, 'public', 'tutorial', `${name}.${type}`), 'base64')
    return `src="data:image/${type === 'jpg' ? 'jpeg' : type};base64,${data}"`
  },
)
writeFileSync(path.join(folder, 'Tutorial.html'), tutorial)
writeFileSync(path.join(release, 'Tutorial.html'), tutorial)

// Windows' own tar writes ZIP files. A plain `tar` could be another program.
const tar = path.join(process.env.SystemRoot, 'System32', 'tar.exe')
execFileSync(tar, ['-a', '-c', '-f', zip, '-C', release, NAME])
console.log(`${zip}\n${Math.round(statSync(zip).size / 1024 / 1024)} MB`)
