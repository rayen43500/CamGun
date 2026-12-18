import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  // Hors localhost, les navigateurs n'autorisent la caméra qu'en HTTPS : `npm run dev:lan`
  // sert donc un certificat auto-signé pour jouer depuis d'autres appareils du réseau.
  plugins: [react(), tailwindcss(), ...(mode === 'lan' ? [basicSsl()] : [])],
  server: {
    port: 5173,
    strictPort: true,
    // MediaPipe envoie des statistiques d'usage à Google : bloquées ici comme en production (voir app.ts).
    headers: { 'Content-Security-Policy': "connect-src 'self' ws: wss:" },
    proxy: {
      '/api': 'http://127.0.0.1:4000',
      '/socket.io': { target: 'http://127.0.0.1:4000', ws: true },
    },
  },
}))
