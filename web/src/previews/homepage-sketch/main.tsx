import ReactDOM from 'react-dom/client'

import i18n from '@/i18n/config'

import { HomepageSketch } from './homepage-sketch'

import '@/styles/index.css'

const root = document.querySelector<HTMLDivElement>('#root')

if (!root) {
  throw new Error('Homepage sketch root element was not found.')
}

void i18n.changeLanguage('zh').then(() => {
  ReactDOM.createRoot(root).render(<HomepageSketch />)
})
