import { createRoot } from 'react-dom/client'

import CustomUpdateSketch from './custom-update.canvas'

import '@/styles/index.css'

function mountSketch() {
  const root = document.querySelector('#root')
  if (root) createRoot(root).render(<CustomUpdateSketch />)
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountSketch, { once: true })
} else {
  mountSketch()
}
