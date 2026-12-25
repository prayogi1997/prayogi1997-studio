import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { renderApi } from './server/renderApi.ts'

/** `--mode web` makes the website for phones and tablets, which only has Image to Vector. */
const website = (): Plugin => ({
  name: 'website',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => ({
      html: html
        .replace(/<title>.*<\/title>/, '<title>Prayogi1997 Image to Vector</title>')
        .replace('/src/main.tsx', '/src/website.tsx'),
      tags: [
        { tag: 'link', attrs: { rel: 'manifest', href: '/manifest.webmanifest' } },
        { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/icon-180.png' } },
        { tag: 'meta', attrs: { name: 'theme-color', content: '#131b2b' } },
        { tag: 'meta', attrs: { name: 'robots', content: 'noindex' } },
      ],
    }),
  },
})

export default defineConfig(({ mode }) =>
  mode === 'web'
    ? { plugins: [react(), tailwindcss(), website()], build: { outDir: 'release/website' } }
    : { plugins: [react(), tailwindcss(), renderApi()] },
)
