import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Root from './Root'
import '@fontsource-variable/inter/wght.css'
import './styles.css'
import './future.css'
import './features.css'
import './minimal.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
