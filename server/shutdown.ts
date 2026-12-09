// Ctrl-C / SIGTERM handling for the CLI's long-running server (production and --dev).
//
// Stopping releases the network side (listening socket, open connections, the live-update
// stream, Blender conversions) and exits. It deliberately doesn't close the file watcher: on
// macOS, closing chokidar's fs.watch handles blocks the event loop for up to several seconds per
// folder, and while it's blocked neither a timeout nor a second Ctrl-C can run. Exiting releases
// the watcher anyway.

import http from 'node:http';
import os from 'node:os';

export interface ShutdownOptions {
  /** Release the server. Must not block the event loop (see above). */
  stop: () => Promise<void>;
  /** Exit anyway this long after the first signal, in ms. */
  timeoutMs?: number;
  log?: (line: string) => void;
  exit?: (code: number) => void;
  /** Where signals come from. `process` outside tests. */
  signals?: NodeJS.EventEmitter;
}

const SIGNALS = ['SIGINT', 'SIGTERM'] as const;

/**
 * First SIGINT / SIGTERM: stop, then exit 0 (1 if stopping fails or takes longer than `timeoutMs`).
 * Another signal while stopping exits at once with 128 + the signal number (130 for Ctrl-C).
 * Only this process exits; nothing is sent to other processes. Returns a function that removes
 * the handlers.
 */
export function exitOnSignals(opts: ShutdownOptions): () => void {
  const {
    stop,
    timeoutMs = 2000,
    log = (line) => console.error(line),
    exit = (code) => process.exit(code),
    signals = process,
  } = opts;
  let stopping = false;
  const onSignal = (signal: NodeJS.Signals) => {
    if (stopping) return exit(128 + (os.constants.signals[signal] ?? 0));
    stopping = true;
    log('\nasset-review: stopping…');
    setTimeout(() => {
      log(`asset-review: still stopping after ${timeoutMs / 1000}s; exiting anyway`);
      exit(1);
    }, timeoutMs).unref();
    stop().then(
      () => exit(0),
      (err: unknown) => {
        log(`asset-review: error while stopping: ${err instanceof Error ? err.message : String(err)}`);
        exit(1);
      },
    );
  };
  for (const s of SIGNALS) signals.on(s, onSignal);
  return () => {
    for (const s of SIGNALS) signals.off(s, onSignal);
  };
}

/**
 * Stop listening and drop every open connection: idle keep-alive sockets, in-flight requests and
 * long-lived streams. A plain `server.close()` waits for all of those to end by themselves, and a
 * browser tab keeps them open indefinitely.
 */
export function closeHttpServer(server: http.Server): Promise<void> {
  return new Promise((resolve) => {
    if (!server.listening) return resolve();
    server.close(() => resolve());
    server.closeAllConnections();
  });
}
