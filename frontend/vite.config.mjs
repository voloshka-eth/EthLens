import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { companionRelay } from './server/companion.mjs';

const target = process.env.ETHLENS_API || 'http://127.0.0.1:80';
const proxy = {'/api': {target, rewrite: path => path.replace(/^\/api\//,'/')}};
const https = process.env.ETHLENS_CERT && process.env.ETHLENS_KEY
  ? { cert: readFileSync(process.env.ETHLENS_CERT), key: readFileSync(process.env.ETHLENS_KEY) }
  : undefined;
export default defineConfig({
  server:{port:5173,strictPort:true,proxy,https},
  preview:{port:5173,strictPort:true,proxy,https},
  plugins:[{
    name:'ethlens-companion',
    configureServer(server){ server.middlewares.use(companionRelay()); },
    configurePreviewServer(server){ server.middlewares.use(companionRelay()); },
  }],
  build:{rollupOptions:{output:{manualChunks:{three:['three']}}}},
});
