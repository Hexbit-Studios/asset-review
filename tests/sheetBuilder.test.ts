import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildSheetJson, parseDurations, parseTagArg, sheetErrors, sheetGrid } from '../shared/sheetBuilder.ts';
import { parseSheetJson } from '../src/formats/sheetJson.ts';
import { imageSize } from '../server/imageSize.ts';
import { ReviewStore } from '../server/store.ts';

const ex = (p: string) => fileURLToPath(new URL(`../examples/${p}`, import.meta.url));

describe('sheet JSON builder', () => {
  it('lays out a grid by columns × rows or by frame size, with margin and spacing', () => {
    expect(sheetGrid({ width: 128, height: 16, cols: 8 }).rects[7]).toEqual({ x: 112, y: 0, w: 16, h: 16 });
    // 2 px margin, 1 px spacing, 10 × 10 frames in a 36 × 25 image: 3 columns, 2 rows.
    const g = sheetGrid({ width: 36, height: 25, frameWidth: 10, frameHeight: 10, margin: 2, spacing: 1 });
    expect([g.cols, g.rows, g.rects.length]).toEqual([3, 2, 6]);
    expect(g.rects[4]).toEqual({ x: 13, y: 13, w: 10, h: 10 });
    expect(sheetGrid({ width: 64, height: 32, cols: 4, rows: 2, count: 6 }).rects).toHaveLength(6);
  });

  it('writes Aseprite hash JSON that the sheet loader reads back', () => {
    const json = buildSheetJson(
      { width: 128, height: 16, cols: 8, fps: 12, durations: { 3: 250 }, tags: [{ name: 'spin', from: 0, to: 7 }, { name: 'wobble', from: 2, to: 4, direction: 'pingpong' }] },
      'chip_spin.png',
    );
    const parsed = parseSheetJson(json);
    expect(parsed.frames).toHaveLength(8);
    expect(parsed.frames.map((f) => f.duration)).toEqual([83, 83, 83, 250, 83, 83, 83, 83]);
    expect(parsed.animations).toEqual([
      { name: 'spin', frames: [0, 1, 2, 3, 4, 5, 6, 7], direction: 'forward' },
      { name: 'wobble', frames: [2, 3, 4], direction: 'pingpong' },
    ]);
    expect(parsed.image).toBe('chip_spin.png');
    expect((json.meta as any).size).toEqual({ w: 128, h: 16 });
  });

  it('keeps keys it does not own when updating', () => {
    const existing = { frames: { old: {} }, meta: { app: 'Aseprite', myKey: 1, frameTags: [{ name: 'x' }] }, custom: true };
    const json = buildSheetJson({ width: 32, height: 16, cols: 2 }, 'a.png', existing) as any;
    expect(Object.keys(json.frames)).toEqual(['a 0', 'a 1']);
    expect(json.custom).toBe(true);
    expect(json.meta).toMatchObject({ app: 'Aseprite', myKey: 1, frameTags: [] });
  });

  it('explains specs that cannot work', () => {
    expect(sheetErrors({ width: 16, height: 16, frameWidth: 32, frameHeight: 32 })).toEqual(["The frames don't fit in the image."]);
    expect(sheetErrors({ width: 64, height: 16, cols: 4, tags: [{ name: 'a', from: 0, to: 4 }, { name: 'a', from: 1, to: 0 }], durations: { 9: 100 } })).toHaveLength(4);
    expect(sheetErrors({ width: 64, height: 16, cols: 4, tags: [{ name: 'a', from: 0, to: 3 }] })).toEqual([]);
  });

  it('parses CLI arguments', () => {
    expect(parseTagArg('idle:0-1:pingpong')).toEqual({ name: 'idle', from: 0, to: 1, direction: 'pingpong' });
    expect(parseTagArg('hit:5')).toEqual({ name: 'hit', from: 5, to: 5, direction: 'forward' });
    expect(() => parseTagArg('spin')).toThrow();
    expect(() => parseTagArg('spin:0-1:sideways')).toThrow();
    expect(parseDurations('3:200, 7:250')).toEqual({ 3: 200, 7: 250 });
  });
});

describe('image size', () => {
  it('reads PNG, GIF and WebP headers', () => {
    expect(imageSize(fs.readFileSync(ex('sprites/chip_spin.png')))).toEqual({ width: 128, height: 16 });
    expect(imageSize(fs.readFileSync(ex('sprites/beacon.gif')))).toEqual({ width: 20, height: 24 });
    expect(imageSize(fs.readFileSync(ex('sprites/beacon.webp')))).toEqual({ width: 20, height: 24 });
    expect(imageSize(new Uint8Array(40))).toBeNull();
  });
});

describe('ReviewStore.writeSheetJson', () => {
  it('writes beside the image and only updates with overwrite', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'asset-review-sheet-'));
    fs.mkdirSync(path.join(root, 'sprites'));
    fs.copyFileSync(ex('sprites/chip_spin.png'), path.join(root, 'sprites/chip_spin.png'));
    const store = new ReviewStore(root);
    const res = store.writeSheetJson('sprites/chip_spin.png', { cols: 8, tags: [{ name: 'spin', from: 0, to: 7 }] });
    expect([res.path, res.updated]).toEqual(['sprites/chip_spin.json', false]);
    expect(JSON.parse(fs.readFileSync(path.join(root, 'sprites/chip_spin.json'), 'utf8')).meta.frameTags[0].name).toBe('spin');
    expect(() => store.writeSheetJson('sprites/chip_spin.png', { cols: 8 })).toThrow(/already exists/);
    expect(store.writeSheetJson('sprites/chip_spin.png', { cols: 4 }, true).updated).toBe(true);
    expect(() => store.writeSheetJson('sprites/missing.png', { cols: 2 })).toThrow(/not found/);
    expect(() => store.writeSheetJson('../outside.png', { cols: 2 })).toThrow();
    fs.rmSync(root, { recursive: true, force: true });
  });
});
