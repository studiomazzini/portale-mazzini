import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    // in sviluppo le chiamate alle Netlify functions vanno al mini-server locale
    // (dev-functions.cjs). In produzione le serve Netlify, questo proxy non c'è.
    proxy: {
      '/.netlify/functions': 'http://localhost:9999',
    },
  },
})
