// Animated WebP without ImageDecoder (Safari, Firefox): split the file into its frames, each
// rewrapped as a still WebP that every browser can decode, plus where and how to draw it.

export interface WebpAnimFrame {
  x: number;
  y: number;
  width: number;
  height: number;
  /** ms */
  duration: number;
  /** Alpha-blend over the canvas (else replace the frame's rectangle). */
  blend: boolean;
  /** Clear the frame's rectangle after showing it. */
  disposeToBackground: boolean;
  /** A standalone still .webp of this frame. */
  still: Uint8Array;
}

export interface WebpAnimation {
  width: number;
  height: number;
  frames: WebpAnimFrame[];
}

const fourcc = (b: Uint8Array, o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
const u24 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

interface Chunk {
  id: string;
  /** Payload (without header or padding). */
  data: Uint8Array;
}

function chunks(b: Uint8Array, start: number, end: number): Chunk[] {
  const out: Chunk[] = [];
  let p = start;
  while (p + 8 <= end) {
    const id = fourcc(b, p);
    const size = u32(b, p + 4);
    out.push({ id, data: b.subarray(p + 8, Math.min(end, p + 8 + size)) });
    p += 8 + size + (size & 1);
  }
  return out;
}

/** Null when the file isn't an animated WebP. */
export function parseAnimatedWebp(bytes: Uint8Array): WebpAnimation | null {
  if (bytes.length < 30 || fourcc(bytes, 0) !== 'RIFF' || fourcc(bytes, 8) !== 'WEBP') return null;
  const top = chunks(bytes, 12, Math.min(bytes.length, 8 + u32(bytes, 4)));
  const vp8x = top.find((c) => c.id === 'VP8X');
  if (!vp8x || !(vp8x.data[0] & 0x02)) return null; // animation flag
  const width = u24(vp8x.data, 4) + 1;
  const height = u24(vp8x.data, 7) + 1;
  const frames: WebpAnimFrame[] = [];
  for (const c of top) {
    if (c.id !== 'ANMF' || c.data.length < 16) continue;
    const d = c.data;
    const fw = u24(d, 6) + 1;
    const fh = u24(d, 9) + 1;
    const flags = d[15];
    const inner = chunks(d, 16, d.length);
    const still = stillWebp(inner, fw, fh);
    if (!still) continue;
    frames.push({
      x: u24(d, 0) * 2,
      y: u24(d, 3) * 2,
      width: fw,
      height: fh,
      duration: u24(d, 12),
      blend: !(flags & 0x02),
      disposeToBackground: !!(flags & 0x01),
      still,
    });
  }
  return frames.length ? { width, height, frames } : null;
}

/** A still WebP file from a frame's ALPH + VP8, or VP8L, chunks. */
function stillWebp(inner: Chunk[], w: number, h: number): Uint8Array | null {
  const image = inner.find((c) => c.id === 'VP8 ' || c.id === 'VP8L');
  if (!image) return null;
  const alpha = image.id === 'VP8 ' ? inner.find((c) => c.id === 'ALPH') : undefined;
  const parts: Chunk[] = [];
  if (alpha) {
    // Lossy with a separate alpha channel needs the extended header.
    const x = new Uint8Array(10);
    x[0] = 0x10; // alpha
    x.set([(w - 1) & 0xff, ((w - 1) >> 8) & 0xff, ((w - 1) >> 16) & 0xff], 4);
    x.set([(h - 1) & 0xff, ((h - 1) >> 8) & 0xff, ((h - 1) >> 16) & 0xff], 7);
    parts.push({ id: 'VP8X', data: x }, alpha);
  }
  parts.push(image);
  const size = 4 + parts.reduce((n, c) => n + 8 + c.data.length + (c.data.length & 1), 0);
  const out = new Uint8Array(8 + size);
  const view = new DataView(out.buffer);
  const put = (s: string, o: number) => [...s].forEach((ch, i) => (out[o + i] = ch.charCodeAt(0)));
  put('RIFF', 0);
  view.setUint32(4, size, true);
  put('WEBP', 8);
  let o = 12;
  for (const c of parts) {
    put(c.id, o);
    view.setUint32(o + 4, c.data.length, true);
    out.set(c.data, o + 8);
    o += 8 + c.data.length + (c.data.length & 1);
  }
  return out;
}
