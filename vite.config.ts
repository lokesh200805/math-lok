import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';
import type { ServerResponse } from 'node:http';
import { handleStorageRequest } from './server/storageHandler.ts';

function readNodeRequestBody(req: Connect.IncomingMessage): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer | string) => {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    });
    req.on('end', () => resolve(new Uint8Array(Buffer.concat(chunks))));
    req.on('error', reject);
  });
}

function attachStorageApiMiddleware(
  middlewares: Connect.Server,
  serverEnv: Record<string, string | undefined>
) {
  middlewares.use('/api/storage', async (req: Connect.IncomingMessage, res: ServerResponse) => {
    try {
      const method = (req.method || 'GET').toUpperCase();
      const fullUrl = new URL(req.originalUrl || req.url || '/api/storage', 'http://localhost');
      const headers = new Headers();
      for (const [key, val] of Object.entries(req.headers)) {
        if (Array.isArray(val)) headers.set(key, val.join(', '));
        else if (typeof val === 'string') headers.set(key, val);
      }

      let body: Uint8Array | undefined;
      if (method !== 'GET' && method !== 'HEAD') {
        body = await readNodeRequestBody(req);
      }

      const webReq = new Request(fullUrl.toString(), {
        method,
        headers,
        body: body ? Buffer.from(body) : undefined,
      });

      const webRes = await handleStorageRequest(webReq, serverEnv);
      res.statusCode = webRes.status;
      webRes.headers.forEach((val, key) => {
        res.setHeader(key, val);
      });
      const resBuf = Buffer.from(await webRes.arrayBuffer());
      res.end(resBuf);
    } catch (err) {
      console.error('[vite/api/storage] Error:', err);
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Local storage API bridge failure.' }));
    }
  });
}

function multiCloudStorageDevPlugin(serverEnv: Record<string, string | undefined>): Plugin {
  return {
    name: 'mathlok-multi-cloud-storage-api',
    configureServer(server) {
      attachStorageApiMiddleware(server.middlewares, serverEnv);
    },
    configurePreviewServer(server) {
      attachStorageApiMiddleware(server.middlewares, serverEnv);
    },
  };
}

export default defineConfig(({ mode }) => {
  // Loaded strictly in Node.js server closure — NEVER injected into client bundles
  const fileEnv = loadEnv(mode, process.cwd(), '');
  const serverEnv: Record<string, string | undefined> = { ...fileEnv, ...process.env };

  return {
    plugins: [
      react(),
      tailwindcss(),
      multiCloudStorageDevPlugin(serverEnv),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icons/icon.svg',
          'icons/icon-192.png',
          'icons/icon-512.png',
          'icons/apple-touch-icon.png',
        ],
        manifest: {
          name: 'MATH LOK ∞ — Personal Knowledge Universe',
          short_name: 'MATH LOK ∞',
          description:
            'Your Personal Universe of Knowledge — Stories, Files, Notes, Formulas, Mathematics Library & Interactive Workspace.',
          theme_color: '#071426',
          background_color: '#071426',
          display: 'standalone',
          orientation: 'any',
          scope: '/',
          start_url: '/',
          categories: ['education', 'productivity', 'utilities'],
          icons: [
            {
              src: '/icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any maskable',
            },
            {
              src: '/icons/icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          navigateFallbackDenylist: [/^\/api\//],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
              },
            },
          ],
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, './src'),
      },
    },
    build: {
      chunkSizeWarningLimit: 1500,
    },
  };
});
