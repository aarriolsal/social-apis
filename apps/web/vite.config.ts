import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // In development the API runs on its own port; in production it serves this app.
    proxy: {
      '/api': process.env.API_URL ?? 'http://localhost:3001',
    },
  },
})
