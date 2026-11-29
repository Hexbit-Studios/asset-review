import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Plus, Trash2 } from 'lucide-react';
import type { ImageLayout } from '../../shared/types.ts';
import { TAG_DIRECTIONS, parseDurations, sheetErrors, sheetGrid, type SheetSpec, type SheetTag } from '../../shared/sheetBuilder.ts';
import type { SpriteAsset } from '../formats/sprite.ts';
import { guessGrid, playbackOrder } from '../formats/sheetJson.ts';
import { api } from '../api.ts';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { AppSelect } from './controls.tsx';

type Form = {
  by: 'grid' | 'size';
  cols: string;
  rows: string;
  frameWidth: string;
  frameHeight: string;
  margin: string;
  spacing: string;
  count: string;
  fps: string;
  durations: string;
  tags: SheetTag[];
};

/** Index after the last cell that has any visible pixel (trailing empty cells are skipped). */
function usedCells(sheet: HTMLCanvasElement, rects: { x: number; y: number; w: number; h: number }[]): number {
  const data = sheet.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, sheet.width, sheet.height).data;
  for (let i = rects.length - 1; i >= 0; i--) {
    const r = rects[i];
    for (let y = r.y; y < Math.min(sheet.height, r.y + r.h); y++)
      for (let x = r.x; x < Math.min(sheet.width, r.x + r.w); x++) if (data[(y * sheet.width + x) * 4 + 3]) return i + 1;
  }
  return 0;
}

/** Starting values: the current sheet JSON, else the grid layout set in the inspector, else a guess. */
function initialForm(sprite: SpriteAsset, layout: ImageLayout | undefined): Form {
  const s = (n: number | undefined) => (n ? String(n) : '');
  if (sprite.source === 'sheet-json') {
    const tags = sprite.animations
      .filter((a) => a.frames.length && a.frames.every((f, i) => f === a.frames[0] + i))
      .map((a) => ({ name: a.name, from: a.frames[0], to: a.frames[a.frames.length - 1], direction: a.direction }));
    const fps = sprite.frames[0]?.duration ? Math.round(1000 / sprite.frames[0].duration) : 10;
    return { by: 'size', cols: '', rows: '', frameWidth: s(sprite.width), frameHeight: s(sprite.height), margin: '', spacing: '', count: s(sprite.frames.length), fps: String(fps), durations: '', tags };
  }
  const grid = layout?.mode === 'grid' ? layout : sprite.layout.mode === 'grid' ? sprite.layout : undefined;
  // No grid set: guess one, as the "looks like a strip" hint does.
  const guess = sprite.sheet ? guessGrid(sprite.sheet.width, sprite.sheet.height) : { cols: 1, rows: 1 };
  const cols = grid?.cols ?? (sprite.source === 'grid' ? Math.round((sprite.sheet?.width ?? 0) / sprite.width) : guess.cols);
  const rows = grid?.rows ?? (sprite.source === 'grid' ? Math.round((sprite.sheet?.height ?? 0) / sprite.height) : guess.rows);
  return {
    by: 'grid',
    cols: s(cols ?? 1),
    rows: s(rows ?? 1),
    frameWidth: '',
    frameHeight: '',
    margin: '',
    spacing: '',
    count: s(grid?.frameCount),
    fps: String(grid?.fps ?? 10),
    durations: '',
    tags: [],
  };
}

/**
 * Describe a sprite sheet (grid, timing, named animations) and save it as `name.json` beside
 * the image, in Aseprite's format, so it animates here and in engines that read that format.
 */
export function SheetDialog(props: {
  image: string;
  sprite: SpriteAsset & { sheet: HTMLCanvasElement };
  layout: ImageLayout | undefined;
  /** A JSON already sits beside the image: confirm before updating it. */
  exists: boolean;
  onClose: () => void;
  onSaved: (path: string, updated: boolean) => void;
}) {
  const sheet = props.sprite.sheet;
  const [form, setForm] = useState<Form>(() => initialForm(props.sprite, props.layout));
  const [preview, setPreview] = useState<number>(-1); // tag index, -1 = all frames
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const num = (v: string) => (v.trim() === '' ? undefined : Number(v));

  // The grid without a frame limit, to find trailing empty cells.
  const base: SheetSpec = {
    width: sheet.width,
    height: sheet.height,
    ...(form.by === 'grid' ? { cols: num(form.cols), rows: num(form.rows) } : { frameWidth: num(form.frameWidth), frameHeight: num(form.frameHeight) }),
    margin: num(form.margin),
    spacing: num(form.spacing),
  };
  const allCells = sheetGrid(base);
  const autoCount = useMemo(() => usedCells(sheet, allCells.rects), [sheet, JSON.stringify(allCells.rects)]); // eslint-disable-line react-hooks/exhaustive-deps
  let durations: Record<number, number> = {};
  let durationError: string | null = null;
  try {
    durations = parseDurations(form.durations);
  } catch (e) {
    durationError = (e as Error).message;
  }
  const spec: SheetSpec = { ...base, count: num(form.count) ?? (autoCount || undefined), fps: num(form.fps), durations, tags: form.tags };
  const grid = sheetGrid(spec);
  const errors = [...(durationError ? [durationError] : []), ...sheetErrors(spec)];
  const jsonPath = props.image.replace(/\.[^.]+$/, '.json');

  const save = async (overwrite = false) => {
    if (props.exists && !overwrite) {
      if (!confirm(`Update ${jsonPath}? Keys this doesn't write are kept.`)) return;
      overwrite = true;
    }
    setSaving(true);
    setServerError(null);
    try {
      const { width: _w, height: _h, ...body } = spec;
      const res = await api.writeSheet(props.image, body, overwrite);
      props.onSaved(res.path, res.updated);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!overwrite && /already exists/.test(msg) && confirm(`${jsonPath} already exists. Update it? Keys this doesn't write are kept.`)) return save(true);
      setServerError(msg);
    } finally {
      setSaving(false);
    }
  };

  const field = (k: keyof Form, label: string, placeholder = '') => (
    <div className="flex flex-col gap-1">
      <Label htmlFor={`sheet-${k}`} className="text-xs font-normal text-muted-foreground">
        {label}
      </Label>
      <Input id={`sheet-${k}`} type="number" min={0} className="h-8" value={form[k] as string} placeholder={placeholder} onChange={(e) => set({ [k]: e.target.value })} />
    </div>
  );
  const setTag = (i: number, patch: Partial<SheetTag>) => set({ tags: form.tags.map((t, j) => (j === i ? { ...t, ...patch } : t)) });

  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent className="flex max-h-[94vh] w-[min(68rem,94vw)] max-w-none! flex-col gap-3 overflow-y-auto sm:max-w-none">
        <DialogHeader>
          <DialogTitle>
            Sheet JSON <span className="font-mono text-xs font-normal text-muted-foreground">{props.image}</span>
          </DialogTitle>
          <DialogDescription>
            Describe the grid and the animations; saving writes <code className="font-mono">{jsonPath}</code> in Aseprite's format, which this viewer, Phaser and PixiJS read.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="flex min-w-0 flex-col gap-3">
            <SheetPreview sheet={sheet} rects={allCells.rects} count={grid.rects.length} highlight={preview >= 0 ? form.tags[preview] : undefined} />
            {grid.rects.length > 0 && !errors.length && (
              <AnimationPreview sheet={sheet} rects={grid.rects} spec={spec} tag={preview >= 0 ? form.tags[preview] : undefined} />
            )}
          </div>
          <div className="flex flex-col gap-3">
            <ToggleGroup type="single" variant="outline" size="sm" value={form.by} onValueChange={(v) => v && set({ by: v as Form['by'] })}>
              <ToggleGroupItem value="grid">Columns × rows</ToggleGroupItem>
              <ToggleGroupItem value="size">Frame size</ToggleGroupItem>
            </ToggleGroup>
            <div className="grid grid-cols-2 gap-2">
              {form.by === 'grid' ? (
                <>
                  {field('cols', 'Columns', '1')}
                  {field('rows', 'Rows', '1')}
                </>
              ) : (
                <>
                  {field('frameWidth', 'Frame width (px)')}
                  {field('frameHeight', 'Frame height (px)')}
                </>
              )}
              {field('margin', 'Margin (px)', '0')}
              {field('spacing', 'Spacing (px)', '0')}
              {field('count', 'Frames', autoCount ? `auto: ${autoCount}` : 'all')}
              {field('fps', 'FPS', '10')}
            </div>
            <p className="-mt-1 text-xs text-muted-foreground">
              {grid.cols} × {grid.rows} cells of {grid.frameWidth} × {grid.frameHeight} px
              {autoCount < allCells.rects.length && !form.count ? `; ${allCells.rects.length - autoCount} empty cell(s) at the end skipped` : ''}.
            </p>
            <div className="flex flex-col gap-1">
              <Label htmlFor="sheet-durations" className="text-xs font-normal text-muted-foreground">
                Frame durations (frame:ms, overrides FPS)
              </Label>
              <Input id="sheet-durations" className="h-8" value={form.durations} placeholder="e.g. 3:200, 7:250" onChange={(e) => set({ durations: e.target.value })} />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">Animations</span>
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  set({ tags: [...form.tags, { name: form.tags.length ? `anim${form.tags.length + 1}` : 'idle', from: 0, to: Math.max(0, grid.rects.length - 1), direction: 'forward' }] });
                  setPreview(form.tags.length);
                }}
              >
                <Plus /> Add
              </Button>
            </div>
            {!form.tags.length && <p className="text-xs text-muted-foreground">None yet: the whole sheet plays as one animation.</p>}
            {form.tags.map((t, i) => (
              <div key={i} className={cn('flex flex-col gap-1.5 rounded-lg border p-2', preview === i && 'border-primary')} onFocusCapture={() => setPreview(i)}>
                <div className="flex items-center gap-1.5">
                  <Input aria-label="Animation name" className="h-7 flex-1" value={t.name} onChange={(e) => setTag(i, { name: e.target.value })} />
                  <Button size="icon-xs" variant="ghost" aria-label={`Preview ${t.name}`} title="Preview" onClick={() => setPreview(preview === i ? -1 : i)}>
                    {preview === i ? <Pause /> : <Play />}
                  </Button>
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={`Remove ${t.name}`}
                    onClick={() => {
                      set({ tags: form.tags.filter((_, j) => j !== i) });
                      setPreview(-1);
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  frames
                  <Input aria-label={`${t.name} first frame`} type="number" min={0} className="h-7 w-14" value={t.from} onChange={(e) => setTag(i, { from: Number(e.target.value) })} />–
                  <Input aria-label={`${t.name} last frame`} type="number" min={0} className="h-7 w-14" value={t.to} onChange={(e) => setTag(i, { to: Number(e.target.value) })} />
                  <AppSelect
                    title={`${t.name} direction`}
                    value={t.direction ?? 'forward'}
                    onChange={(v) => setTag(i, { direction: v as SheetTag['direction'] })}
                    options={TAG_DIRECTIONS.map((d) => ({ value: d, label: d.replace('_', ' ') }))}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
        {[...errors, ...(serverError ? [serverError] : [])].map((e) => (
          <p key={e} className="text-sm text-destructive">
            {e}
          </p>
        ))}
        <DialogFooter className="items-center sm:justify-between">
          <span className="text-xs text-muted-foreground">
            {grid.rects.length} frame(s){form.tags.length ? `, ${form.tags.length} animation(s)` : ''} → {jsonPath}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={props.onClose}>
              Cancel
            </Button>
            <Button disabled={saving || errors.length > 0} onClick={() => save()}>
              {saving ? 'Saving…' : 'Save JSON'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The sheet with numbered cells; cells past the frame count are dimmed, the previewed animation's are highlighted. */
function SheetPreview(props: { sheet: HTMLCanvasElement; rects: { x: number; y: number; w: number; h: number }[]; count: number; highlight?: SheetTag }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { sheet } = props;
  useEffect(() => {
    const c = ref.current!;
    c.width = sheet.width;
    c.height = sheet.height;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(sheet, 0, 0);
  }, [sheet]);
  const scale = Math.max(1, Math.min(8, Math.floor(560 / sheet.width) || 1));
  const w = sheet.width * scale;
  const h = sheet.height * scale;
  const inTag = (i: number) => !!props.highlight && i >= props.highlight.from && i <= props.highlight.to;
  return (
    <div className="max-h-[50vh] overflow-auto rounded-md border bg-[repeating-conic-gradient(var(--muted)_0_25%,transparent_0_50%)] bg-[length:16px_16px]">
      <div className="relative" style={{ width: w, height: h }}>
        <canvas ref={ref} className="absolute inset-0 size-full [image-rendering:pixelated]" />
        <svg className="absolute inset-0 size-full" viewBox={`0 0 ${sheet.width} ${sheet.height}`} aria-label="Frame grid">
          {props.rects.map((r, i) => (
            <g key={i}>
              <rect
                x={r.x + 0.5 / scale}
                y={r.y + 0.5 / scale}
                width={r.w - 1 / scale}
                height={r.h - 1 / scale}
                fill={i >= props.count ? 'rgba(0,0,0,0.45)' : inTag(i) ? 'color-mix(in oklab, var(--primary) 25%, transparent)' : 'none'}
                stroke={inTag(i) ? 'var(--primary)' : 'rgba(255,43,214,0.8)'}
                strokeWidth={(inTag(i) ? 2 : 1) / scale}
              />
              {i < props.count && (
                <text x={r.x + 3 / scale} y={r.y + 13 / scale} fontSize={11 / scale} fill="#fff" stroke="#000" strokeWidth={2 / scale} paintOrder="stroke" fontFamily="ui-monospace, monospace">
                  {i}
                </text>
              )}
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

/** Plays the previewed animation (or every frame) with the timing and direction being edited. */
function AnimationPreview(props: { sheet: HTMLCanvasElement; rects: { x: number; y: number; w: number; h: number }[]; spec: SheetSpec; tag?: SheetTag }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [shown, setShown] = useState(0);
  const { rects, spec, tag } = props;
  const frames = tag ? Array.from({ length: Math.max(0, tag.to - tag.from + 1) }, (_, i) => tag.from + i).filter((i) => i < rects.length) : rects.map((_, i) => i);
  const order = playbackOrder(frames, tag?.direction ?? 'forward');
  const key = JSON.stringify([order, spec.fps, spec.durations]);
  useEffect(() => {
    if (!order.length) return;
    let step = 0;
    let timer = 0;
    const base = 1000 / (spec.fps && spec.fps > 0 ? spec.fps : 10);
    const tick = () => {
      const i = order[step % order.length];
      setShown(i);
      step++;
      timer = window.setTimeout(tick, spec.durations?.[i] ?? base);
    };
    tick();
    return () => clearTimeout(timer);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const r = rects[shown] ?? rects[0];
  const zoom = Math.max(1, Math.min(8, Math.floor(160 / Math.max(r.w, r.h))));
  useEffect(() => {
    const c = ref.current;
    if (!c || !r) return;
    c.width = r.w;
    c.height = r.h;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, r.w, r.h);
    ctx.drawImage(props.sheet, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  });
  return (
    <div className="flex items-center gap-3">
      <canvas
        ref={ref}
        aria-label="Animation preview"
        className="rounded-md border bg-[repeating-conic-gradient(var(--muted)_0_25%,transparent_0_50%)] bg-[length:16px_16px] [image-rendering:pixelated]"
        style={{ width: r.w * zoom, height: r.h * zoom }}
      />
      <span className="text-xs text-muted-foreground">
        {tag ? tag.name : 'all frames'} · frame {shown}
      </span>
    </div>
  );
}
