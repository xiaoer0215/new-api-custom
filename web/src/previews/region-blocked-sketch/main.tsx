import ReactDOM from 'react-dom/client'

import i18n from '@/i18n/config'

import { RegionBlockedSketch } from './region-blocked-sketch'

import '@/styles/index.css'

const root = document.querySelector<HTMLDivElement>('#root')

if (!root) {
  throw new Error('Region blocked sketch root element was not found.')
}

const language = localStorage.getItem('i18nextLng') === 'en' ? 'en' : 'zh'
void i18n.changeLanguage(language).then(() => {
  ReactDOM.createRoot(root).render(<RegionBlockedSketch />)
})
