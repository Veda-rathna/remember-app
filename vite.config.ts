import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import apiPlugin from './dev/apiPlugin'

/** Writes dist/sw.js with the list of files to cache ahead, so every page works offline. */
function serviceWorker(): Plugin {
  return {
    name: 'lifora-sw',
    apply: 'build',
    closeBundle() {
      const dist = path.resolve('dist')
      const assets = readdirSync(path.join(dist, 'assets'))
        // fonts: the latin and latin-ext woff2 files (letters and the rupee sign); other scripts are cached when first needed
        .filter((f) => !/\.(woff|ttf)$/.test(f) && !(f.endsWith('.woff2') && !/-latin(-ext)?-(\d|wght)/.test(f)))
        .map((f) => `/assets/${f}`)
      const files = ['/index.html', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/apple-touch-icon.png', ...assets]
      const version = createHash('sha1').update(files.join()).update(readFileSync(path.join(dist, 'index.html'))).digest('hex').slice(0, 10)
      const src = readFileSync(path.resolve('sw/sw.js'), 'utf8').replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify(files))
      writeFileSync(path.join(dist, 'sw.js'), src)
    },
  }
}

export default defineConfig({
  plugins: [react(), apiPlugin(), serviceWorker()],
  // Preact runs the same React code at a fraction of the size (about 60 KB less to download on every first visit)
  resolve: {
    alias: [
      { find: /^react-dom\/client$/, replacement: 'preact/compat/client' },
      { find: /^react\/jsx-runtime$/, replacement: 'preact/jsx-runtime' },
      { find: /^react\/jsx-dev-runtime$/, replacement: 'preact/jsx-dev-runtime' },
      { find: /^react-dom$/, replacement: 'preact/compat' },
      { find: /^react$/, replacement: 'preact/compat' },
    ],
  },
  build: {
    target: 'es2022',
    cssCodeSplit: true,
    modulePreload: { polyfill: false },
    rollupOptions: {
      output: {
        // the UI library rarely changes between releases, so it stays cached across deploys
        manualChunks: (id) => (/node_modules\/(preact|react|react-dom|scheduler)\//.test(id) ? 'ui-lib' : undefined),
      },
    },
  },
})
