import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { renderApi } from './server/renderApi'

export default defineConfig({
  plugins: [react(), tailwindcss(), renderApi()],
})
