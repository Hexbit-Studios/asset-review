// Animated GIF decoder for browsers without ImageDecoder (Safari, Firefox). Pure TypeScript:
// returns every frame fully composited (disposal and transparency applied) as RGBA.

export interface GifFrame {
  rgba: Uint8ClampedArray;
  /** ms */
  delay: number;
}

export interface DecodedGif {
  width: number;
  height: number;
  frames: GifFrame[];
}

export function isGif(b: Uint8Array) {
  return b.length > 13 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38; // GIF8
}

export function decodeGif(bytes: Uint8Array): DecodedGif {
  if (!isGif(bytes)) throw new Error('Not a GIF file');
  let p = 6;
  const u16 = () => {
    const v = bytes[p] | (bytes[p + 1] << 8);
    p += 2;
    return v;
  };
  const width = u16();
  const height = u16();
  const flags = bytes[p++];
  p += 2; // background colour index, pixel aspect ratio
  const readTable = (size: number) => {
    const t = bytes.subarray(p, p + size * 3);
    p += size * 3;
    return t;
  };
  const globalTable = flags & 0x80 ? readTable(2 << (flags & 7)) : null;

  const canvas = new Uint8ClampedArray(width * height * 4);
  const frames: GifFrame[] = [];
  // Graphic control extension for the next image.
  let delay = 0;
  let transparent = -1;
  let disposal = 0;

  const subBlocks = () => {
    const parts: Uint8Array[] = [];
    let total = 0;
    while (p < bytes.length) {
      const n = bytes[p++];
      if (!n) break;
      parts.push(bytes.subarray(p, p + n));
      total += n;
      p += n;
    }
    const out = new Uint8Array(total);
    let o = 0;
    for (const part of parts) {
      out.set(part, o);
      o += part.length;
    }
    return out;
  };

  while (p < bytes.length) {
    const block = bytes[p++];
    if (block === 0x3b) break; // trailer
    if (block === 0x21) {
      const label = bytes[p++];
      if (label === 0xf9) {
        const data = subBlocks();
        disposal = (data[0] >> 2) & 7;
        delay = (data[1] | (data[2] << 8)) * 10;
        transparent = data[0] & 1 ? data[3] : -1;
      } else subBlocks();
      continue;
    }
    if (block !== 0x2c) break; // unknown block: stop with what we have

    const fx = u16(),
      fy = u16(),
      fw = u16(),
      fh = u16();
    const iflags = bytes[p++];
    const table = iflags & 0x80 ? readTable(2 << (iflags & 7)) : globalTable;
    const interlaced = !!(iflags & 0x40);
    const minCode = bytes[p++];
    const indices = lzwDecode(subBlocks(), minCode, fw * fh);

    const saved = disposal === 3 ? canvas.slice() : null;
    const rows = interlaced ? interlaceOrder(fh) : null;
    if (table) {
      for (let i = 0; i < fw * fh; i++) {
        const idx = indices[i];
        if (idx === transparent || idx * 3 + 2 >= table.length) continue;
        const row = rows ? rows[Math.floor(i / fw)] : Math.floor(i / fw);
        const x = fx + (i % fw),
          y = fy + row;
        if (x >= width || y >= height) continue;
        const o = (y * width + x) * 4;
        canvas[o] = table[idx * 3];
        canvas[o + 1] = table[idx * 3 + 1];
        canvas[o + 2] = table[idx * 3 + 2];
        canvas[o + 3] = 255;
      }
    }
    // Browsers play very short delays at 100 ms; match them.
    frames.push({ rgba: canvas.slice(), delay: delay <= 10 ? 100 : delay });

    if (disposal === 2) {
      for (let y = fy; y < Math.min(height, fy + fh); y++) canvas.fill(0, (y * width + fx) * 4, (y * width + Math.min(width, fx + fw)) * 4);
    } else if (disposal === 3 && saved) canvas.set(saved);
    delay = 0;
    transparent = -1;
    disposal = 0;
  }
  return { width, height, frames };
}

/** Row order of an interlaced image: index in the data → row in the image. */
function interlaceOrder(h: number): number[] {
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

function lzwDecode(data: Uint8Array, minCodeSize: number, pixelCount: number): Uint8Array {
  const out = new Uint8Array(pixelCount);
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  // Each dictionary entry: previous code + last byte; lengths speed up output.
  const prefix = new Int32Array(4096);
  const suffix = new Uint8Array(4096);
  const length = new Uint16Array(4096);
  for (let i = 0; i < clear; i++) {
    prefix[i] = -1;
    suffix[i] = i;
    length[i] = 1;
  }
  let size = minCodeSize + 1;
  let next = end + 1;
  let prev = -1;
  let bits = 0,
    acc = 0,
    pos = 0,
    o = 0;
  while (o < pixelCount) {
    while (bits < size && pos < data.length) {
      acc |= data[pos++] << bits;
      bits += 8;
    }
    if (bits < size) break;
    const code = acc & ((1 << size) - 1);
    acc >>>= size;
    bits -= size;
    if (code === clear) {
      size = minCodeSize + 1;
      next = end + 1;
      prev = -1;
      continue;
    }
    if (code === end) break;
    let cur = code;
    if (code >= next) {
      // KwKwK: the code being defined right now.
      if (prev < 0) break;
      cur = prev;
    }
    // Write the string for `cur` backwards.
    const len = length[cur];
    let first = 0;
    for (let i = len - 1, c = cur; i >= 0; i--, c = prefix[c]) {
      if (o + i < pixelCount) out[o + i] = suffix[c];
      if (i === 0) first = suffix[c];
    }
    o += len;
    if (code >= next) {
      if (o < pixelCount) out[o] = first;
      o++;
    }
    if (prev >= 0 && next < 4096) {
      prefix[next] = prev;
      suffix[next] = first;
      length[next] = length[prev] + 1;
      next++;
      if (next === 1 << size && size < 12) size++;
    }
    prev = code;
  }
  return out;
}
