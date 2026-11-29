import { useCallback, useEffect, useRef, useState } from 'react';
import { Circle, Crosshair, Info, MoveUpRight, PenLine, Undo2 } from 'lucide-react';
import type { NoteInfo, NoteMarker, NoteStroke } from '../../shared/types.ts';
import { drawMarkers, MARKER_COLOR } from './capture.ts';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';

type Tool = 'marker' | NoteStroke['tool'];
const TOOLS: [Tool, string, typeof Crosshair][] = [
  ['marker', 'Marker: click to add, right-click to remove', Crosshair],
  ['arrow', 'Arrow: drag from tail to head', MoveUpRight],
  ['ellipse', 'Ellipse: drag across it', Circle],
  ['freehand', 'Freehand: draw', PenLine],
];
const COLORS = [MARKER_COLOR, '#ffd400', '#22e5ff', '#ff4d4d', '#ffffff'];

export interface ComposerState {
  asset: string;
  clean: HTMLCanvasElement;
  markers: NoteMarker[];
  /** Arrows, ellipses and freehand lines drawn in the dialog. */
  strokes: NoteStroke[];
  view: Record<string, unknown>;
  caption: string[];
  /** Set when the note is about an inspector info item. */
  info?: NoteInfo;
}

/**
 * Dialog shown after pressing N. The screenshot is already taken (frozen at keypress) with a
 * marker where the cursor was. Click the image to add markers (right-click removes one), or
 * draw arrows, ellipses and freehand lines. Undo (⌘/Ctrl+Z) takes back the last addition.
 */
export function NoteComposer(props: {
  state: ComposerState;
  onCancel: () => void;
  onSave: (state: ComposerState, text: string) => Promise<void>;
  onChange: (state: ComposerState) => void;
}) {
  const { state } = props;
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const canvasEl = useRef<HTMLCanvasElement | null>(null);
  const [tool, setTool] = useState<Tool>('marker');
  const [color, setColor] = useState(COLORS[0]);
  /** The stroke being drawn (not yet in state.strokes). */
  const [drawing, setDrawing] = useState<NoteStroke | null>(null);
  /** What each addition was, newest last, for undo. */
  const history = useRef<('marker' | 'stroke')[]>(state.markers.map(() => 'marker'));

  const draw = useCallback(() => {
    const c = canvasEl.current;
    if (!c) return;
    const marked = drawMarkers(state.clean, state.markers, drawing ? [...state.strokes, drawing] : state.strokes);
    c.width = marked.width;
    c.height = marked.height;
    c.getContext('2d')!.drawImage(marked, 0, 0);
  }, [state.clean, state.markers, state.strokes, drawing]);
  useEffect(draw, [draw]);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setErr(null);
    try {
      await props.onSave(state, text.trim());
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  };

  const pos = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const clamp = (n: number) => Math.max(0, Math.min(1, n));
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };
  const pt = (e: React.MouseEvent<HTMLCanvasElement>): [number, number] => {
    const p = pos(e);
    return [p.x, p.y];
  };

  const undo = () => {
    // Markers removed by right-click leave stale entries; skip past them.
    while (history.current.length) {
      const kind = history.current.pop();
      if (kind === 'stroke' && state.strokes.length) return props.onChange({ ...state, strokes: state.strokes.slice(0, -1) });
      if (kind === 'marker' && state.markers.length) return props.onChange({ ...state, markers: state.markers.slice(0, -1) });
    }
  };
  const canUndo = state.markers.length > 0 || state.strokes.length > 0;

  const finishStroke = () => {
    if (!drawing) return;
    const [a, b] = [drawing.points[0], drawing.points[drawing.points.length - 1]];
    const big = drawing.tool === 'freehand' ? drawing.points.length > 2 : Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.01;
    if (big) {
      history.current.push('stroke');
      props.onChange({ ...state, strokes: [...state.strokes, drawing] });
    }
    setDrawing(null);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && props.onCancel()}>
      <DialogContent
        className="flex max-h-[94vh] w-[min(72rem,94vw)] max-w-none! flex-col gap-3 overflow-y-auto sm:max-w-none"
        onKeyDown={(e) => {
          // ⌘/Ctrl+Z undoes drawings, except while typing (where it undoes text).
          if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !(e.target as HTMLElement).closest('textarea, input')) {
            e.preventDefault();
            undo();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            New note <span className="font-mono text-xs font-normal text-muted-foreground">{state.asset}</span>
            {state.info && (
              <Badge variant="outline" className="border-info text-info" title="This note is about an inspector info item">
                <Info /> {state.info.key}: <b>{state.info.value}</b>
              </Badge>
            )}
          </DialogTitle>
          <DialogDescription>
            {state.markers.length} marker(s){state.strokes.length ? `, ${state.strokes.length} drawing(s)` : ''}. {TOOLS.find(([t]) => t === tool)![1]}.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup type="single" variant="outline" size="sm" value={tool} onValueChange={(v) => v && setTool(v as Tool)} aria-label="Drawing tool">
            {TOOLS.map(([t, label, Icon]) => (
              <ToggleGroupItem key={t} value={t} title={label} aria-label={label.split(':')[0]}>
                <Icon />
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className={cn('flex items-center gap-1', tool === 'marker' && 'opacity-40')} role="radiogroup" aria-label="Drawing colour">
            {COLORS.map((c) => (
              <button
                key={c}
                role="radio"
                aria-checked={c === color}
                aria-label={c}
                title="Drawing colour"
                disabled={tool === 'marker'}
                className={cn('size-6 rounded-full border border-foreground/25 ring-offset-2 ring-offset-background', c === color && 'ring-2 ring-ring')}
                style={{ background: c }}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
          <Button size="sm" variant="outline" disabled={!canUndo} onClick={undo} title="Undo the last marker or drawing (⌘/Ctrl+Z)">
            <Undo2 /> Undo
          </Button>
        </div>
        <canvas
          ref={(c) => {
            canvasEl.current = c;
            draw();
          }}
          className="composer-shot cursor-crosshair touch-none rounded-md"
          title={tool === 'marker' ? 'Click to add a marker · right-click to remove the nearest' : TOOLS.find(([t]) => t === tool)![1]}
          onClick={(e) => {
            if (tool !== 'marker') return;
            history.current.push('marker');
            props.onChange({ ...state, markers: [...state.markers, pos(e)] });
          }}
          onPointerDown={(e) => {
            if (tool === 'marker' || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            const p = pt(e);
            setDrawing({ tool, color, points: tool === 'freehand' ? [p] : [p, p] });
          }}
          onPointerMove={(e) => {
            if (!drawing) return;
            const p = pt(e);
            if (drawing.tool !== 'freehand') return setDrawing({ ...drawing, points: [drawing.points[0], p] });
            const last = drawing.points[drawing.points.length - 1];
            if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.002) setDrawing({ ...drawing, points: [...drawing.points, p] });
          }}
          onPointerUp={finishStroke}
          onPointerCancel={() => setDrawing(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            if (!state.markers.length) return;
            const p = pos(e);
            let best = 0;
            state.markers.forEach((m, i) => {
              if (Math.hypot(m.x - p.x, m.y - p.y) < Math.hypot(state.markers[best].x - p.x, state.markers[best].y - p.y)) best = i;
            });
            props.onChange({ ...state, markers: state.markers.filter((_, i) => i !== best) });
          }}
        />
        <Textarea
          autoFocus
          rows={4}
          placeholder={
            state.info
              ? `What's wrong with ${state.info.key}? e.g. "should be under 800", "too low for a hero prop" (Enter to save)`
              : 'What should change? (Enter to save · Shift+Enter for newline · Esc to cancel)'
          }
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              save();
            }
          }}
        />
        {err && <p className="text-sm text-destructive">{err}</p>}
        <DialogFooter className="items-center sm:justify-between">
          <span className="text-xs text-muted-foreground">{state.caption.join(' · ')}</span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={props.onCancel}>
              Cancel
            </Button>
            <Button disabled={saving} onClick={save}>
              {saving ? 'Saving…' : 'Save note'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
