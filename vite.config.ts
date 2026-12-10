import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const token = loadEnv(mode, resolve(import.meta.dirname, '../coaching-backend'), 'API_').API_TOKEN

  return {
    plugins: [react()],
    server: {
      host: 'localhost',
      port: 5173,
      strictPort: true,
      proxy: {
        '/v1/': {
          target: 'http://127.0.0.1:8080',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        },
      },
    },
  }
})
