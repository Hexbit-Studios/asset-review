// Minimal animated GIF encoder for fixtures and tests: one global palette, per-frame
// rectangles, transparency and disposal.

export interface GifWriterFrame {
  x?: number;
  y?: number;
  w: number;
  h: number;
  /** Palette indices, w * h. */
  indices: Uint8Array;
  /** ms (stored in centiseconds). */
  delay: number;
  /** 0/1 keep, 2 clear to transparent, 3 restore previous. */
  disposal?: 0 | 1 | 2 | 3;
  transparent?: number;
  interlace?: boolean;
}

export function encodeGif(opts: { width: number; height: number; palette: [number, number, number][]; frames: GifWriterFrame[] }): Uint8Array {
  const out: number[] = [];
  const u16 = (v: number) => out.push(v & 0xff, (v >> 8) & 0xff);
  let bitsPerColor = 1;
  while (1 << bitsPerColor < opts.palette.length) bitsPerColor++;
  const tableSize = 1 << bitsPerColor;

  out.push(...[...'GIF89a'].map((c) => c.charCodeAt(0)));
  u16(opts.width);
  u16(opts.height);
  out.push(0x80 | (7 << 4) | (bitsPerColor - 1), 0, 0);
  for (let i = 0; i < tableSize; i++) out.push(...(opts.palette[i] ?? [0, 0, 0]));
  // Loop forever (NETSCAPE2.0).
  out.push(0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0);

  for (const f of opts.frames) {
    const transparent = f.transparent ?? -1;
    out.push(0x21, 0xf9, 4, ((f.disposal ?? 0) << 2) | (transparent >= 0 ? 1 : 0));
    u16(Math.round(f.delay / 10));
    out.push(Math.max(0, transparent), 0);
    out.push(0x2c);
    u16(f.x ?? 0);
    u16(f.y ?? 0);
    u16(f.w);
    u16(f.h);
    out.push(f.interlace ? 0x40 : 0);
    const minCode = Math.max(2, bitsPerColor);
    const rows = f.interlace ? interlaceRows(f.h) : null;
    const ordered = rows ? new Uint8Array(f.w * f.h) : f.indices;
    if (rows) rows.forEach((row, i) => ordered.set(f.indices.subarray(row * f.w, row * f.w + f.w), i * f.w));
    out.push(minCode);
    const data = lzwEncode(ordered, minCode);
    for (let i = 0; i < data.length; i += 255) {
      const chunk = data.subarray(i, i + 255);
      out.push(chunk.length, ...chunk);
    }
    out.push(0);
  }
  out.push(0x3b);
  return Uint8Array.from(out);
}

function interlaceRows(h: number): number[] {
  const rows: number[] = [];
  for (const [start, step] of [
    [0, 8],
    [4, 8],
    [2, 4],
    [1, 2],
  ])
    for (let y = start; y < h; y += step) rows.push(y);
  return rows;
}

function lzwEncode(indices: Uint8Array, minCodeSize: number): Uint8Array {
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  const bytes: number[] = [];
  let acc = 0,
    bits = 0;
  let size = minCodeSize + 1;
  const write = (code: number) => {
    acc |= code << bits;
    bits += size;
    while (bits >= 8) {
      bytes.push(acc & 0xff);
      acc >>>= 8;
      bits -= 8;
    }
  };
  let dict = new Map<number, number>();
  let next = end + 1;
  write(clear);
  if (!indices.length) {
    write(end);
    if (bits) bytes.push(acc & 0xff);
    return Uint8Array.from(bytes);
  }
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const hit = dict.get(key);
    if (hit !== undefined) {
      prefix = hit;
      continue;
    }
    write(prefix);
    if (next < 4096) {
      dict.set(key, next++);
      // The decoder adds this entry one code later, so it widens one code later too.
      if (next > 1 << size && size < 12) size++;
    } else {
      write(clear);
      dict = new Map();
      size = minCodeSize + 1;
      next = end + 1;
    }
    prefix = k;
  }
  write(prefix);
  write(end);
  if (bits) bytes.push(acc & 0xff);
  return Uint8Array.from(bytes);
}
