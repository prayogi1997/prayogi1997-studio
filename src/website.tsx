import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import VectorApp from './vector/VectorApp'
import './index.css'

// Entry point of the website for phones and tablets. See vite.config.ts.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <VectorApp />
  </StrictMode>,
)
