import { describe, expect, it } from 'vitest';
import { decodeGif } from '../src/formats/gif.ts';
import { encodeGif } from '../scripts/lib/gifWriter.ts';

const palette: [number, number, number][] = [
  [0, 0, 0],
  [255, 0, 0],
  [0, 255, 0],
  [0, 0, 255],
];
const px = (g: ReturnType<typeof decodeGif>, f: number, x: number, y: number) => [...g.frames[f].rgba.subarray((y * g.width + x) * 4, (y * g.width + x) * 4 + 4)];

describe('GIF decoder', () => {
  it('round-trips frames, rectangles, transparency and disposal', () => {
    const fill = (w: number, h: number, i: number) => new Uint8Array(w * h).fill(i);
    const gif = encodeGif({
      width: 4,
      height: 4,
      palette,
      frames: [
        { w: 4, h: 4, indices: fill(4, 4, 1), delay: 50 },
        // 2×2 green patch at (1, 1) with a transparent corner; cleared afterwards.
        { x: 1, y: 1, w: 2, h: 2, indices: Uint8Array.from([2, 2, 2, 0]), transparent: 0, delay: 70, disposal: 2 },
        // A blue pixel at (0, 0) only; restored afterwards.
        { x: 0, y: 0, w: 1, h: 1, indices: Uint8Array.from([3]), delay: 0, disposal: 3 },
        { x: 3, y: 3, w: 1, h: 1, indices: Uint8Array.from([2]), delay: 100 },
      ],
    });
    const g = decodeGif(gif);
    expect([g.width, g.height, g.frames.length]).toEqual([4, 4, 4]);
    expect(g.frames.map((f) => f.delay)).toEqual([50, 70, 100, 100]); // 0 plays at 100 ms
    expect(px(g, 0, 0, 0)).toEqual([255, 0, 0, 255]);
    expect(px(g, 1, 1, 1)).toEqual([0, 255, 0, 255]);
    expect(px(g, 1, 2, 2)).toEqual([255, 0, 0, 255]); // transparent pixel shows the frame below
    // Frame 1 disposed to transparent; frame 2 draws (0, 0) blue.
    expect(px(g, 2, 1, 1)).toEqual([0, 0, 0, 0]);
    expect(px(g, 2, 0, 0)).toEqual([0, 0, 255, 255]);
    // Frame 2 restored to previous: (0, 0) red again.
    expect(px(g, 3, 0, 0)).toEqual([255, 0, 0, 255]);
    expect(px(g, 3, 3, 3)).toEqual([0, 255, 0, 255]);
  });

  it('decodes long, noisy and interlaced images (code widths up to 12 bits, dictionary resets)', () => {
    const w = 200,
      h = 150;
    let seed = 7;
    const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 16) & 3;
    const indices = Uint8Array.from({ length: w * h }, rand);
    for (const interlace of [false, true]) {
      const g = decodeGif(encodeGif({ width: w, height: h, palette, frames: [{ w, h, indices, delay: 100, interlace }] }));
      const back = Uint8Array.from({ length: w * h }, (_, i) => palette.findIndex((c) => c[0] === g.frames[0].rgba[i * 4] && c[1] === g.frames[0].rgba[i * 4 + 1] && c[2] === g.frames[0].rgba[i * 4 + 2]));
      expect(back).toEqual(indices);
    }
  });

  it('rejects other files', () => {
    expect(() => decodeGif(new Uint8Array(20))).toThrow();
  });
});
