import { afterEach, describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exitOnSignals } from '../server/shutdown.ts';
import { startServer } from '../server/serve.ts';

const repo = fileURLToPath(new URL('..', import.meta.url));
const tmpDirs: string[] = [];
const tmpDir = (prefix: string) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of tmpDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

/** exitOnSignals wired to a fake process: records log lines and exit codes. */
function harness(stop: () => Promise<void>, timeoutMs = 2000) {
  const signals = new EventEmitter();
  const log: string[] = [];
  const exits: number[] = [];
  let exited: (code: number) => void;
  const firstExit = new Promise<number>((r) => (exited = r));
  const dispose = exitOnSignals({
    stop,
    timeoutMs,
    signals,
    log: (l) => log.push(l),
    exit: (code) => {
      exits.push(code);
      exited(code);
    },
  });
  return { signals, log, exits, firstExit, dispose };
}

const never = () => new Promise<void>(() => {});

describe('exitOnSignals', () => {
  it('stops, says so, and exits 0', async () => {
    let stopped = 0;
    const h = harness(async () => void stopped++);
    h.signals.emit('SIGINT', 'SIGINT');
    expect(await h.firstExit).toBe(0);
    expect(stopped).toBe(1);
    expect(h.log).toEqual(['\nasset-review: stopping…']);
  });

  it('handles SIGTERM the same way', async () => {
    const h = harness(async () => {});
    h.signals.emit('SIGTERM', 'SIGTERM');
    expect(await h.firstExit).toBe(0);
  });

  it('exits at once on a second Ctrl-C (130) or SIGTERM (143)', () => {
    const a = harness(never);
    a.signals.emit('SIGINT', 'SIGINT');
    a.signals.emit('SIGINT', 'SIGINT');
    expect(a.exits).toEqual([130]);
    a.dispose();

    const b = harness(never);
    b.signals.emit('SIGINT', 'SIGINT');
    b.signals.emit('SIGTERM', 'SIGTERM');
    expect(b.exits).toEqual([143]);
    b.dispose();
  });

  it('gives up and exits 1 when stopping hangs', async () => {
    const h = harness(never, 50);
    const t0 = Date.now();
    h.signals.emit('SIGINT', 'SIGINT');
    expect(await h.firstExit).toBe(1);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(h.log[1]).toMatch(/still stopping/);
  });

  it('exits 1 when stopping fails', async () => {
    const h = harness(() => Promise.reject(new Error('boom')));
    h.signals.emit('SIGINT', 'SIGINT');
    expect(await h.firstExit).toBe(1);
    expect(h.log[1]).toMatch(/boom/);
  });

  it('removes its handlers when disposed', () => {
    const h = harness(never);
    h.dispose();
    expect(h.signals.listenerCount('SIGINT') + h.signals.listenerCount('SIGTERM')).toBe(0);
  });
});

/**
 * Connections a viewer tab keeps open: the SSE stream, an idle keep-alive socket, and a request
 * still in flight (like a Blender conversion or a slow upload; here, a body that never finishes).
 * A plain server.close() waits for the in-flight request forever.
 */
async function holdConnections(url: string) {
  const agent = new http.Agent({ keepAlive: true });
  await new Promise<void>((resolve, reject) =>
    http.get(new URL('/api/info', url), { agent }, (res) => res.resume().on('end', resolve)).on('error', reject),
  );
  const events = await new Promise<http.IncomingMessage>((resolve, reject) =>
    http.get(new URL('/api/events', url), resolve).on('error', reject),
  );
  events.on('error', () => {}); // the server drops it on shutdown
  events.resume();
  const upload = http.request(new URL('/api/config', url), { method: 'PATCH', headers: { 'Content-Length': '1000' } });
  upload.on('error', () => {}); // the server drops it on shutdown
  upload.write('{"bloom":');
  await new Promise((r) => setTimeout(r, 100)); // let the server start reading it
  return () => {
    agent.destroy();
    events.destroy();
    upload.destroy();
  };
}

function testRoot() {
  const root = tmpDir('asset-review-shutdown-');
  fs.mkdirSync(path.join(root, 'sprites'));
  fs.writeFileSync(path.join(root, 'sprites/hero.png'), 'png-bytes');
  return root;
}

describe('production server closeHttp()', () => {
  it('returns promptly while a viewer holds connections open', async () => {
    const clientDir = tmpDir('asset-review-client-');
    fs.writeFileSync(path.join(clientDir, 'index.html'), '<!doctype html><title>asset-review</title>');
    const server = await startServer({ root: testRoot(), clientDir, port: 0, open: false });
    const release = await holdConnections(server.url);
    try {
      const t0 = Date.now();
      await server.closeHttp();
      expect(Date.now() - t0).toBeLessThan(500);
    } finally {
      release();
      await server.close();
    }
  }, 20000);
});

// The CLI end to end: start it, hold connections open like a viewer tab, send SIGINT to that one
// process, and expect a clean exit.
async function cliStopsOnSigint(extraArgs: string[]) {
  const child = spawn(process.execPath, [path.join(repo, 'bin/asset-review.ts'), testRoot(), '--no-open', '--port', '0', ...extraArgs], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) =>
    child.on('exit', (code, signal) => resolve({ code, signal })),
  );
  let release = () => {};
  try {
    const url = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`server didn't start:\n${out}`)), 20000);
      child.stdout.on('data', () => {
        const m = /➜\s+(?:Local:\s+)?(http:\/\/\S+)/.exec(out.replace(/\x1b\[[0-9;]*m/g, ''));
        if (m) {
          clearTimeout(timer);
          resolve(m[1]);
        }
      });
      void exited.then(() => reject(new Error(`server exited early:\n${out}`)));
    });
    release = await holdConnections(url);
    const t0 = Date.now();
    child.kill('SIGINT');
    const result = await Promise.race([exited, new Promise<null>((r) => setTimeout(() => r(null), 5000))]);
    expect(result, `exit within 5s of SIGINT (null: still running):\n${out}`).toEqual({ code: 0, signal: null });
    expect(Date.now() - t0).toBeLessThan(3000);
    expect(out).toContain('asset-review: stopping…');
  } finally {
    release();
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  }
}

// Windows has no POSIX signals: child.kill('SIGINT') terminates the process outright.
describe.skipIf(process.platform === 'win32')('CLI shutdown', () => {
  const built = fs.existsSync(path.join(repo, 'dist/client/index.html'));
  it.skipIf(!built)('production server exits 0 on Ctrl-C with a viewer connected', () => cliStopsOnSigint([]), 30000);
  it('--dev server exits 0 on Ctrl-C with a viewer connected', () => cliStopsOnSigint(['--dev']), 30000);
});
