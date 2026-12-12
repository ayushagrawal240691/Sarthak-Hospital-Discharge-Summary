import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import type { Reader } from './ai/readApi'
import type { Api } from './cloud/api'

async function start() {
  let cloud: Api | undefined
  let reader: Reader | undefined
  // Only with `npm run dev` on your computer: ?fakecloud uses a pretend database (codes NURSE42,
  // ADMIN99). import.meta.env.DEV is false in the built app, so this is left out of it entirely.
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('fakecloud')) {
    const fake = (await import('./cloud/fakeCloud')).makeFakeCloud()
    cloud = fake.api
    reader = fake.reader
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App {...(cloud ? { cloud, reader } : {})} />
    </StrictMode>,
  )
}

void start()
