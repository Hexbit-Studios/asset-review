// Builds an Aseprite-style sheet JSON ("--data", hash form) for a grid sprite sheet, so a
// sheet without metadata becomes named, timed animations that engines can read too.
// Pure: used by the viewer's sheet dialog, the server and the `asset-review sheet` CLI.

export type TagDirection = 'forward' | 'reverse' | 'pingpong' | 'pingpong_reverse';
export const TAG_DIRECTIONS: TagDirection[] = ['forward', 'reverse', 'pingpong', 'pingpong_reverse'];

export interface SheetTag {
  name: string;
  /** Frame indices, inclusive. */
  from: number;
  to: number;
  direction?: TagDirection;
}

export interface SheetSpec {
  /** Image size in pixels. */
  width: number;
  height: number;
  /** Grid by columns × rows, or by frame size (frame size wins when both are given). */
  cols?: number;
  rows?: number;
  frameWidth?: number;
  frameHeight?: number;
  /** Pixels around the grid / between cells. */
  margin?: number;
  spacing?: number;
  /** Frames to use, in reading order (default: every cell). */
  count?: number;
  /** Default timing; per-frame `durations` (ms) override it. */
  fps?: number;
  durations?: Record<number, number>;
  tags?: SheetTag[];
}

export interface SheetGrid {
  cols: number;
  rows: number;
  frameWidth: number;
  frameHeight: number;
  rects: { x: number; y: number; w: number; h: number }[];
}

export function sheetGrid(spec: SheetSpec): SheetGrid {
  const m = Math.max(0, spec.margin ?? 0);
  const s = Math.max(0, spec.spacing ?? 0);
  let { cols, rows, frameWidth: fw, frameHeight: fh } = spec;
  if (fw && fh) {
    cols = Math.max(0, Math.floor((spec.width - 2 * m + s) / (fw + s)));
    rows = Math.max(0, Math.floor((spec.height - 2 * m + s) / (fh + s)));
  } else {
    cols = Math.max(1, cols ?? 1);
    rows = Math.max(1, rows ?? 1);
    fw = Math.floor((spec.width - 2 * m - (cols - 1) * s) / cols);
    fh = Math.floor((spec.height - 2 * m - (rows - 1) * s) / rows);
  }
  const cells = cols * rows;
  const count = Math.min(cells, spec.count ?? cells);
  const rects = Array.from({ length: Math.max(0, count) }, (_, i) => ({
    x: m + (i % cols) * (fw + s),
    y: m + Math.floor(i / cols) * (fh + s),
    w: fw!,
    h: fh!,
  }));
  return { cols, rows, frameWidth: fw, frameHeight: fh, rects };
}

/** Problems that make the spec unusable, as sentences for the UI / CLI. */
export function sheetErrors(spec: SheetSpec): string[] {
  const errs: string[] = [];
  const g = sheetGrid(spec);
  if (!(g.frameWidth >= 1 && g.frameHeight >= 1) || !g.cols || !g.rows) errs.push("The frames don't fit in the image.");
  else if (!g.rects.length) errs.push('No frames.');
  const n = g.rects.length;
  if (spec.fps !== undefined && !(spec.fps > 0)) errs.push('FPS must be above 0.');
  for (const [i, ms] of Object.entries(spec.durations ?? {})) {
    if (!(Number(i) >= 0 && Number(i) < n)) errs.push(`Duration for frame ${i}: there is no such frame (0–${n - 1}).`);
    if (!(ms > 0)) errs.push(`Duration for frame ${i} must be above 0 ms.`);
  }
  const names = new Set<string>();
  for (const t of spec.tags ?? []) {
    if (!t.name.trim()) errs.push('Every animation needs a name.');
    else if (names.has(t.name.trim())) errs.push(`Two animations are called "${t.name.trim()}".`);
    names.add(t.name.trim());
    if (!(Number.isInteger(t.from) && Number.isInteger(t.to) && t.from >= 0 && t.to < n && t.from <= t.to))
      errs.push(`"${t.name}" frames ${t.from}–${t.to} must be within 0–${n - 1}, first ≤ last.`);
  }
  return errs;
}

/**
 * The sheet JSON for `spec`. With `existing` (the file being updated), keys this tool doesn't
 * own are kept: everything outside `frames`, and everything in `meta` except image, size and
 * frameTags.
 */
export function buildSheetJson(spec: SheetSpec, imageName: string, existing?: Record<string, unknown>): Record<string, unknown> {
  const g = sheetGrid(spec);
  const base = Math.round(1000 / (spec.fps && spec.fps > 0 ? spec.fps : 10));
  const stem = imageName.replace(/\.[^.]+$/, '');
  const frames: Record<string, unknown> = {};
  g.rects.forEach((r, i) => {
    frames[`${stem} ${i}`] = {
      frame: r,
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: r.w, h: r.h },
      sourceSize: { w: r.w, h: r.h },
      duration: Math.round(spec.durations?.[i] ?? base),
    };
  });
  const oldMeta = existing && typeof existing.meta === 'object' && existing.meta ? (existing.meta as Record<string, unknown>) : {};
  return {
    ...existing,
    frames,
    meta: {
      app: 'asset-review',
      format: 'RGBA8888',
      scale: '1',
      ...oldMeta,
      image: imageName,
      size: { w: spec.width, h: spec.height },
      frameTags: (spec.tags ?? []).map((t) => ({ name: t.name.trim(), from: t.from, to: t.to, direction: t.direction ?? 'forward' })),
    },
  };
}

/** "spin:0-7" or "idle:0-1:pingpong" (CLI). */
export function parseTagArg(arg: string): SheetTag {
  const m = /^([^:]+):(\d+)(?:-(\d+))?(?::([a-z_]+))?$/.exec(arg.trim());
  if (!m) throw new Error(`Bad animation "${arg}": use name:from-to[:direction], e.g. spin:0-7 or idle:0-1:pingpong`);
  const direction = (m[4] ?? 'forward') as TagDirection;
  if (!TAG_DIRECTIONS.includes(direction)) throw new Error(`Bad direction "${m[4]}": use ${TAG_DIRECTIONS.join(', ')}`);
  return { name: m[1], from: Number(m[2]), to: Number(m[3] ?? m[2]), direction };
}

/** "3:200, 7:250" → { 3: 200, 7: 250 } (frame:ms). */
export function parseDurations(arg: string): Record<number, number> {
  const out: Record<number, number> = {};
  for (const part of arg.split(/[,\s]+/).filter(Boolean)) {
    const m = /^(\d+):(\d+(?:\.\d+)?)$/.exec(part);
    if (!m) throw new Error(`Bad duration "${part}": use frame:ms, e.g. 3:200`);
    out[Number(m[1])] = Number(m[2]);
  }
  return out;
}
