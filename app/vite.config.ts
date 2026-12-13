import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  // Where the app lives on the website. GitHub Pages serves it at
  // /Sarthak-Hospital-Discharge-Summary/, so the deploy workflow sets BASE_PATH; on your computer it's just /.
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
  // The template and sample data live in ../data, outside app/, so let the dev server read them.
  server: { fs: { allow: ['..'] } },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/testSetup.ts'],
    // Screen tests walk through the (timed) sample AI; give them room when the computer is busy.
    testTimeout: 20_000,
  },
})
