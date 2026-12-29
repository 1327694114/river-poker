import { Server } from 'node:http'

import { defineConfig } from 'vite'
import { attachRooms } from './server/socket'

export default defineConfig({
  server: { host: true, port: 5173, strictPort: true },
  base: './',
  worker: { format: 'es' },
  plugins: [
    {
      name: 'river-poker-lan',
      configureServer(server) {
        if (server.httpServer instanceof Server) attachRooms(server.httpServer)
      },
      configurePreviewServer(server) {
        if (server.httpServer instanceof Server) attachRooms(server.httpServer)
      },
    },
  ],
})
