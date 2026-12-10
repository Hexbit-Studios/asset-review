// Regenerates the README screenshots (docs/screenshots/*.png) from the tracked examples.
//   pnpm screenshots [outDir]
// Builds the UI, copies examples/ to a temp folder (so no notes land in the repo), starts the
// production server and drives it with Playwright. Uses an installed Chrome, else Playwright's
// Chromium (`npx playwright-core install chromium`).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium, type Browser, type Page } from 'playwright-core';

process.env.REVIEW_AUTHOR = 'reviewer';
const { startServer } = await import('../server/serve.ts');
const { ReviewStore } = await import('../server/store.ts');

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const outDir = path.resolve(process.argv[2] ?? path.join(repo, 'docs/screenshots'));
const VIEWPORT = { width: 1440, height: 900 };

// ---------------------------------------------------------------- review folder

// Named "examples" so the asset list header matches the repo.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'asset-review-shots-'));
const root = path.join(tmp, 'examples');
const tracked = execFileSync('git', ['ls-files', 'examples'], { cwd: repo, encoding: 'utf8' })
  .split('\n')
  .filter((f) => f && !f.startsWith('examples/.review/'));
for (const f of tracked) {
  const dest = path.join(root, path.relative('examples', f));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(repo, f), dest);
}

const server = await startServer({ root, clientDir: path.join(repo, 'dist/client'), port: 0, open: false });
let browser: Browser | undefined;
try {
  browser = await launch();
  fs.mkdirSync(outDir, { recursive: true });
  await overview(browser);
  await notes(browser);
  await spriteStack(browser);
  await aseprite(browser);
  console.log(`Screenshots written to ${path.relative(process.cwd(), outDir) || '.'}`);
} finally {
  await browser?.close();
  await server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}

// ---------------------------------------------------------------- scenes

/** The robot (CC0, Quaternius) mid-wave under Studio, with its face morph targets in the inspector. */
async function overview(b: Browser) {
  const page = await open(b, 'models/robot.glb', { theme: 'dark', settings: { lighting: 'studio', bgModel: 'dark' } });
  await page.evaluate(() => {
    const v = viewer();
    const pb = v.content.playback;
    pb.setClip(pb.state().clips.findIndex((c: { name: string }) => c.name === 'Wave'));
    pb.pause();
    pb.seek(0.6);
    // Pull back a little so the raised arm and the feet stay in frame.
    v.camera.position.sub(v.controls.target).multiplyScalar(1.2).add(v.controls.target);
    v.controls.update();
  });
  await shoot(page, 'overview');
}

/** The note dialog with a marker on the lantern's glass (CC0, Poly Haven), then the note's thread once a reply came back. */
async function notes(b: Browser) {
  const page = await open(b, 'models/lantern.glb', { theme: 'dark', settings: { lighting: 'night', bgModel: 'dark' } });
  await settle(page);
  // Point at the glass and press N: the note gets a marker under the cursor.
  const glass = await page.evaluate(() => {
    const v = viewer();
    let glass: any;
    v.content.root.traverse((o: any) => !glass && o.isMesh && /glass/i.test(o.name + (o.parent?.name ?? '')) && (glass = o));
    glass.geometry.computeBoundingBox();
    const p = glass.localToWorld(glass.geometry.boundingBox.getCenter(v.camera.position.clone())).project(v.camera);
    const r = v.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
  });
  await page.mouse.move(glass.x, glass.y);
  await page.keyboard.press('n');
  const text = 'The glass is perfectly clear, so the lantern reads as brand new. Add a smoky tint and soot near the top.';
  await page.getByRole('dialog').getByRole('textbox').fill(text);
  await shoot(page, 'note-composer');

  await page.getByRole('button', { name: 'Save note' }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  // The agent's side: reply and mark it addressed, as `asset-review reply` does.
  const store = new ReviewStore(root);
  const note = store.listNotes().find((n) => n.text === text)!;
  store.updateNote(note.id, {
    status: 'addressed',
    reply: { author: 'claude', text: 'Tinted the glass light smoke grey and added a soot gradient to the top third of its roughness map, then re-exported.' },
  });
  await page.getByRole('tab', { name: 'Notes' }).click();
  await page.getByText('ADDRESSED', { exact: false }).first().waitFor();
  await page.getByRole('button', { name: 'Go to view' }).first().click();
  await page.mouse.move(VIEWPORT.width / 2, VIEWPORT.height / 2);
  // Wait out the "Note saved" toast.
  await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15_000 });
  await shoot(page, 'notes');
}

/** A 15-slice sprite stack turned to 68 degrees. */
async function spriteStack(b: Browser) {
  const page = await open(b, 'stacks/hovercar.stack15.png', { theme: 'dark', settings: { spriteScale: 8 } });
  await page.evaluate(() => {
    const pb = viewer().content.playback;
    pb.pause();
    pb.seek(68);
  });
  await shoot(page, 'sprite-stack');
}

/** An Aseprite file on its blink tag with the hidden glow layer switched on (light theme). */
async function aseprite(b: Browser) {
  const page = await open(b, 'sprites/drone.aseprite', { theme: 'light', settings: { spriteScale: 16 } });
  await page.evaluate(() => {
    const pb = viewer().content.playback;
    pb.setClip(pb.state().clips.findIndex((c: { name: string }) => c.name === 'blink'));
    pb.pause();
    pb.seekFrame(1);
  });
  await page.getByRole('checkbox', { name: 'glow' }).check();
  // Fold bloom away so the layer list fits.
  await page.locator('[data-slot="collapsible-trigger"]', { hasText: 'Bloom' }).click();
  // Checking scrolled the inspector and focused the row; put both back.
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    document.querySelectorAll('*').forEach((el) => el.scrollTop && (el.scrollTop = 0));
  });
  await page.mouse.move(VIEWPORT.width / 2, VIEWPORT.height / 2);
  await shoot(page, 'aseprite');
}

// ---------------------------------------------------------------- helpers

declare function viewer(): any;

async function launch(): Promise<Browser> {
  try {
    return await chromium.launch({ channel: 'chrome' });
  } catch {
    try {
      return await chromium.launch();
    } catch (err) {
      console.error('No browser found. Install Google Chrome, or run: npx playwright-core install chromium');
      throw err;
    }
  }
}

/** A fresh page (own storage) showing one asset with the given theme and viewer settings. */
async function open(b: Browser, asset: string, opts: { theme: 'light' | 'dark'; settings: Record<string, unknown> }): Promise<Page> {
  const context = await b.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, colorScheme: opts.theme });
  await context.addInitScript(
    ({ theme, settings }) => {
      localStorage.setItem('asset-review:theme', theme);
      localStorage.setItem('asset-review:viewer-settings', JSON.stringify({ ...settings, settingsVersion: 6 }));
      (window as any).viewer = () => (window as any).__assetReview.viewer;
    },
    { theme: opts.theme, settings: opts.settings },
  );
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error(`${asset}: ${e}`));
  await page.goto(`${server.url}#asset=${encodeURIComponent(asset)}`);
  await page.locator('table').getByText(/Triangles|Source/).first().waitFor({ timeout: 30_000 });
  return page;
}

/** Let the timeline poll, the bloom settle and fonts load. */
async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
}

async function shoot(page: Page, name: string) {
  await settle(page);
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  console.log(`  ${name}.png`);
}
