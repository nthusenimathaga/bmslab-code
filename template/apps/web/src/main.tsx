import { KitProvider } from '@app/ui'
import '@app/ui/app.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import manifest from '../../../manifest.json'
import { App } from './App'
import { RouterLink } from './lib/link'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <KitProvider theme={manifest.theme} layout={manifest.layout} link={RouterLink}>
        <App />
      </KitProvider>
    </BrowserRouter>
  </StrictMode>,
)
