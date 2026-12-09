import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ConfigError, sanitizeConfigPatch } from '../server/configPatch.ts';
import { ReviewStore } from '../server/store.ts';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

describe('sanitizeConfigPatch', () => {
  it('keeps known keys, trims text and turns empty values into removals', () => {
    expect(sanitizeConfigPatch({ name: '  Game ', author: '', texelDensity: 64, unitsPerMetre: null, extra: 1 })).toEqual({
      name: 'Game',
      author: null,
      texelDensity: 64,
      unitsPerMetre: null,
    });
  });

  it('rejects numbers that are not positive', () => {
    for (const bad of [0, -1, 'x', Infinity]) expect(() => sanitizeConfigPatch({ pixelsPerUnit: bad })).toThrow(ConfigError);
  });

  it('normalises ignore entries and refuses ones leaving the project', () => {
    expect(sanitizeConfigPatch({ ignore: [' reference/', './exports/old', 'exports\\old', ''] })).toEqual({ ignore: ['reference', 'exports/old'] });
    expect(sanitizeConfigPatch({ ignore: [] })).toEqual({ ignore: null });
    expect(() => sanitizeConfigPatch({ ignore: ['../secrets'] })).toThrow(ConfigError);
    expect(() => sanitizeConfigPatch({ ignore: 'reference' })).toThrow(ConfigError);
  });

  it('round-trips through the store, leaving unknown keys alone', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'asset-review-'));
    dirs.push(root);
    fs.writeFileSync(path.join(root, 'review.config.json'), JSON.stringify({ name: 'Old', custom: true, ignore: ['a'] }));
    fs.mkdirSync(path.join(root, 'reference'));
    fs.writeFileSync(path.join(root, 'reference/x.png'), 'x');
    fs.writeFileSync(path.join(root, 'hero.png'), 'x');
    const store = new ReviewStore(root);
    expect(store.listAssets().map((a) => a.path)).toEqual(['hero.png', 'reference/x.png']);
    store.updateConfig(sanitizeConfigPatch({ name: '', ignore: ['reference'], texelDensity: 128 }));
    expect(JSON.parse(fs.readFileSync(path.join(root, 'review.config.json'), 'utf8'))).toEqual({ custom: true, ignore: ['reference'], texelDensity: 128 });
    expect(store.listAssets().map((a) => a.path)).toEqual(['hero.png']);
  });
});
