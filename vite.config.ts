import { fileURLToPath } from 'node:url';
import type { Plugin, PreviewServer, ViteDevServer } from 'vite';
import { defineConfig } from 'vite';

const SERPENT_ROUTES = new Set(['/lab/serpent', '/lab/serpent/']);

function serpentRouteRewrite(): Plugin {
  const rewrite = (
    req: { url?: string },
    _res: unknown,
    next: () => void,
  ): void => {
    if (req.url) {
      const queryIndex = req.url.indexOf('?');
      const pathname = queryIndex === -1 ? req.url : req.url.slice(0, queryIndex);
      if (SERPENT_ROUTES.has(pathname)) {
        const search = queryIndex === -1 ? '' : req.url.slice(queryIndex);
        req.url = `/lab/serpent/index.html${search}`;
      }
    }
    next();
  };

  return {
    name: 'serpent-route-rewrite',
    configureServer(server: ViteDevServer) {
      server.middlewares.use(rewrite);
    },
    configurePreviewServer(server: PreviewServer) {
      server.middlewares.use(rewrite);
    },
  };
}

export default defineConfig({
  plugins: [serpentRouteRewrite()],
  build: {
    rolldownOptions: {
      input: {
        home: fileURLToPath(new URL('./index.html', import.meta.url)),
        serpent: fileURLToPath(new URL('./lab/serpent/index.html', import.meta.url)),
      },
    },
  },
});
