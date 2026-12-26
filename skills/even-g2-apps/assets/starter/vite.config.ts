import { defineConfig } from 'vite'

// If hot reload fails on the phone, pin server.hmr.host to this machine's LAN IP:
// the phone cannot reach "localhost".
export default defineConfig({
  base: './', // packaged assets must resolve relative to index.html
  server: { host: true, port: 5173, strictPort: true },
  build: { target: 'es2022', sourcemap: false },
})
