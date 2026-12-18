import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Root from './Root'
import { options } from 'preact'
import { AskHost, TipHost, touchOnly } from './ui'
import { PushOfferHost } from './PushOffer'
import { startListMotion } from './motion'
import '@fontsource-variable/inter/wght.css'
import './styles.css'
import './future.css'
import './features.css'
import './minimal.css'
import './motion.css'
import './tokens.css'
import './glass.css'

// Phones and tablets: no text box takes the cursor by itself (that opens the keyboard over the
// dialog before it is seen). The keyboard comes up only when a text box is tapped.
const prevVnode = options.vnode
options.vnode = (v) => {
  const p = v.props as Record<string, unknown> | null
  if (p && typeof v.type === 'string' && (p.autoFocus || p.autofocus) && touchOnly()) { delete p.autoFocus; delete p.autofocus }
  prevVnode?.(v)
}

// Keep sheets and small dialogs above the on-screen keyboard. Chrome on Android resizes the page
// for us (interactive-widget in index.html); Safari does not, so --kb holds the keyboard height there.
const vv = window.visualViewport
if (vv) {
  const root = document.documentElement
  const fit = () => {
    const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
    root.style.setProperty('--kb', kb > 80 ? `${kb}px` : '0px')
    root.classList.toggle('kb-open', kb > 80)
    const a = document.activeElement as HTMLElement | null
    if (kb > 80 && a?.closest('.modal, .sheet') && a.matches('input, textarea')) a.scrollIntoView({ block: 'nearest' })
  }
  vv.addEventListener('resize', fit)
  vv.addEventListener('scroll', fit)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
    <AskHost />
    <PushOfferHost />
    <TipHost />
  </StrictMode>,
)
void startListMotion()
