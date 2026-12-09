// Dev-mode host: mounts the review backend as Vite middleware so the UI gets hot reload while
// working on the tool itself. The published package uses server/serve.ts instead.

import type { Plugin, ViteDevServer } from 'vite';
import { createReviewApp, type ReviewApp } from './app.ts';

export function reviewPlugin(rootDir: string): Plugin {
  let app: ReviewApp | undefined;
  return {
    name: 'asset-review',
    configureServer(server: ViteDevServer) {
      const current = createReviewApp(rootDir);
      app = current;
      server.middlewares.use((req, res, next) => {
        current.handle(req, res).then((handled) => (handled ? undefined : next()), next);
      });
    },
    // Runs on a restart (vite.config.ts edited: Vite reloads the config, so the new server gets
    // a new plugin instance) and on server.close(). Not when only the HTTP server is closed, so
    // the CLI can drop connections and exit without waiting for the file watcher to close.
    async closeServer() {
      const closing = app;
      app = undefined;
      await closing?.close();
    },
  };
}
