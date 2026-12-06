import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import { ItemsProvider } from './data/itemsStore.tsx'
import './style.css'

// /item/<slug>/ and /w/<slug>/ are fully prerendered standalone pages: the
// static markup above #app is the whole page. Mounting the app there would
// append a second, duplicate site below the item (navbar, tabs, catalogue),
// which is why those pages used to look like two pages stapled together.
// Every other route still needs the SPA, so only skip the mount when the URL
// is one of the standalone ones.
const standalonePage = /^\/(?:ru\/)?(?:item|w)\//.test(window.location.pathname)

if (!standalonePage) {
  ReactDOM.createRoot(document.getElementById('app')!).render(
    <React.StrictMode>
      <ItemsProvider>
        <App />
      </ItemsProvider>
    </React.StrictMode>,
  )
}
