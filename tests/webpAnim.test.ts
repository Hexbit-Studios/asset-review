import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { parseAnimatedWebp } from '../src/formats/webpAnim.ts';

const read = (p: string) => new Uint8Array(fs.readFileSync(new URL(`../examples/${p}`, import.meta.url)));

describe('animated WebP parsing', () => {
  it('splits the example into positioned still frames', () => {
    const anim = parseAnimatedWebp(read('sprites/beacon.webp'))!;
    expect([anim.width, anim.height]).toEqual([20, 24]);
    expect(anim.frames.map((f) => f.duration)).toEqual([300, 120, 120, 120, 300]);
    // Partial frames with offsets, and the spark is disposed to background.
    expect(anim.frames.some((f) => f.x > 0 || f.y > 0)).toBe(true);
    expect(anim.frames.some((f) => f.disposeToBackground)).toBe(true);
    for (const f of anim.frames) {
      const s = f.still;
      expect(String.fromCharCode(...s.subarray(0, 4), ...s.subarray(8, 12))).toBe('RIFFWEBP');
      // RIFF size covers the rest of the file.
      expect(new DataView(s.buffer, s.byteOffset).getUint32(4, true)).toBe(s.length - 8);
      expect(f.x + f.width).toBeLessThanOrEqual(anim.width);
      expect(f.y + f.height).toBeLessThanOrEqual(anim.height);
    }
  });

  it('is null for still images and other files', () => {
    expect(parseAnimatedWebp(read('sprites/beacon.gif'))).toBeNull();
    expect(parseAnimatedWebp(new Uint8Array(64))).toBeNull();
  });
});
