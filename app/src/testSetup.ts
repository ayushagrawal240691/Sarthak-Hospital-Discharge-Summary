import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => {
  cleanup()
  // Database tests run in plain Node, where there is no browser storage.
  if (typeof window !== 'undefined') {
    window.sessionStorage.clear()
    window.localStorage.clear()
  }
})
