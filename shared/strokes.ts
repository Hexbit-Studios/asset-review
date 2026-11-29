// Note drawings (arrows, ellipses, freehand): validation, geometry and a text form for the CLI.
// The geometry is SVG path data, used by the screenshot (canvas Path2D) and the viewport overlay (SVG).
import type { NoteStroke } from './types.ts';

export const STROKE_TOOLS = ['arrow', 'ellipse', 'freehand'] as const;
const MAX_STROKES = 200;
const MAX_POINTS = 4000;

/** Keep only well-formed strokes (the API accepts strokes from any client). */
export function sanitizeStrokes(input: unknown): NoteStroke[] {
  if (!Array.isArray(input)) return [];
  const out: NoteStroke[] = [];
  for (const s of input.slice(0, MAX_STROKES)) {
    if (!s || typeof s !== 'object') continue;
    const { tool, color, points } = s as Record<string, unknown>;
    if (!STROKE_TOOLS.includes(tool as NoteStroke['tool'])) continue;
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) continue;
    if (!Array.isArray(points)) continue;
    const pts = points
      .slice(0, MAX_POINTS)
      .filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === 'number' && Number.isFinite(n)))
      .map(([x, y]) => [round(x), round(y)] as [number, number]);
    if (pts.length < 2) continue;
    out.push({ tool: tool as NoteStroke['tool'], color: color.toLowerCase(), points: tool === 'freehand' ? pts : pts.slice(0, 2) });
  }
  return out;
}

const round = (n: number) => Math.round(n * 1e4) / 1e4;

/**
 * SVG path data for a stroke on a w × h image. `scale` sizes the arrow head (1 = 1200 px wide
 * screenshot, like the markers).
 */
export function strokePath(s: NoteStroke, w: number, h: number, scale = 1): string {
  const pts = s.points.map(([x, y]) => [x * w, y * h] as const);
  const f = (n: number) => +n.toFixed(2);
  if (s.tool === 'ellipse') {
    const [[x0, y0], [x1, y1]] = pts;
    const cx = (x0 + x1) / 2,
      cy = (y0 + y1) / 2;
    const rx = Math.max(Math.abs(x1 - x0) / 2, 0.5),
      ry = Math.max(Math.abs(y1 - y0) / 2, 0.5);
    return `M${f(cx - rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx + rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx - rx)} ${f(cy)}Z`;
  }
  if (s.tool === 'arrow') {
    const [[x0, y0], [x1, y1]] = pts;
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    const head = Math.min(22 * scale, len * 0.5);
    const ux = (x1 - x0) / len,
      uy = (y1 - y0) / len;
    // Two barbs at ±28° from the shaft.
    const barb = (sign: number) => {
      const a = sign * 0.49;
      const bx = -(ux * Math.cos(a) - uy * Math.sin(a)) * head;
      const by = -(ux * Math.sin(a) + uy * Math.cos(a)) * head;
      return `M${f(x1 + bx)} ${f(y1 + by)}L${f(x1)} ${f(y1)}`;
    };
    return `M${f(x0)} ${f(y0)}L${f(x1)} ${f(y1)}${barb(1)}${barb(-1)}`;
  }
  return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)} ${f(y)}`).join('');
}

/** One line per stroke, for `asset-review notes` (agents read coordinates from it). */
export function describeStroke(s: NoteStroke): string {
  const p = ([x, y]: [number, number]) => `(${x.toFixed(3)}, ${y.toFixed(3)})`;
  const [a, b] = s.points;
  if (s.tool === 'arrow') return `arrow ${p(a)} → ${p(b)} ${s.color}`;
  if (s.tool === 'ellipse') return `ellipse ${p(a)}–${p(b)} ${s.color}`;
  return `freehand ${s.points.length} points from ${p(a)} to ${p(s.points[s.points.length - 1])} ${s.color}`;
}
