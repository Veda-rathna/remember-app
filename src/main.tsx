import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Root from './Root'
import { AskHost, TipHost } from './ui'
import { PushOfferHost } from './PushOffer'
import { startListMotion } from './motion'
import '@fontsource-variable/inter/wght.css'
import './styles.css'
import './future.css'
import './features.css'
import './minimal.css'
import './motion.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
    <AskHost />
    <PushOfferHost />
    <TipHost />
  </StrictMode>,
)
void startListMotion()
