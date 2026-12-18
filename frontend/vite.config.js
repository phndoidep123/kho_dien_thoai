import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Proxy để frontend (5173) gọi backend FastAPI (8000) cả REST lẫn WebSocket, không vướng CORS.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8000',
      '/uploads': 'http://localhost:8000',
      '/ws': { target: 'ws://localhost:8000', ws: true },
    },
  },
})
