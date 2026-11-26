import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import type { Plugin } from 'vite'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

function localNetlifyApiPlugin(): Plugin {
  return {
    name: 'local-netlify-api-middleware',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const urlObj = new URL(req.url || '/', 'http://localhost');
        const pathname = urlObj.pathname;

        const routeMap: Record<string, string> = {
          '/api/auth-login': 'netlify/functions/auth-login.mjs',
          '/api/tenants': 'netlify/functions/auth-tenants.mjs',
          '/api/client-data': 'netlify/functions/client-data.mjs',
        };

        const handlerRelPath = routeMap[pathname];
        if (!handlerRelPath) {
          return next();
        }

        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          const bodyStr = Buffer.concat(chunks).toString('utf8');
          const absPath = path.resolve(process.cwd(), handlerRelPath);
          const mod = await import(`${pathToFileURL(absPath).href}?t=${Date.now()}`);
          const queryStringParameters: Record<string, string> = {};
          urlObj.searchParams.forEach((value, key) => {
            queryStringParameters[key] = value;
          });

          const result = await mod.handler({
            httpMethod: req.method || 'GET',
            headers: req.headers,
            queryStringParameters,
            body: bodyStr,
          });

          res.statusCode = result.statusCode || 200;
          if (result.headers) {
            for (const [k, v] of Object.entries(result.headers)) {
              res.setHeader(k, String(v));
            }
          }
          res.end(result.body || '');
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Internal API error' }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localNetlifyApiPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          charts: ['recharts'],
          xlsx: ['xlsx'],
          icons: ['lucide-react'],
        },
      },
    },
  },
})
