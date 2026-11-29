import { useRef, useState } from 'react';
import { Columns2, Crosshair, X } from 'lucide-react';
import type { Note } from '../../shared/types.ts';
import { fileUrl } from '../api.ts';
import { noteFrameStyle } from './noteFrame.ts';
import { strokePath } from '../../shared/strokes.ts';
import { STROKE_WIDTH } from './capture.ts';
import { Button } from '@/components/ui/button';

/**
 * The viewport overlay for a note shown with Go to view: its markers and a banner, and in
 * compare mode the note's original (clean) screenshot over the live render, split by a
 * draggable divider: before on the left, now on the right.
 */
export function NoteOverlay(props: {
  note: Note;
  pixelSpace: boolean;
  comparing: boolean;
  onCompare: (on: boolean) => void;
  /** Restore the note's view again (after orbiting away from it). */
  onRealign: () => void;
  onClose: () => void;
}) {
  const { note } = props;
  const [split, setSplit] = useState(0.5);
  const root = useRef<HTMLDivElement>(null);
  const frame = noteFrameStyle(note.view?.viewport, props.pixelSpace);
  const canCompare = !!note.cleanScreenshot;
  const comparing = props.comparing && canCompare;

  const drag = (e: React.PointerEvent) => {
    const r = root.current?.getBoundingClientRect();
    if (r) setSplit(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)));
  };

  return (
    <div ref={root} className="pointer-events-none absolute inset-0 overflow-hidden">
      {comparing && (
        <>
          <div className="absolute inset-0" style={{ clipPath: `inset(0 ${(1 - split) * 100}% 0 0)` }}>
            <div className="absolute" style={frame}>
              <img src={fileUrl(note.cleanScreenshot!)} alt="The view when the note was written" draggable={false} className="size-full select-none" />
            </div>
          </div>
          <div className="absolute top-2.5 left-2.5 rounded-md bg-popover/90 px-2 py-0.5 text-xs font-medium text-popover-foreground backdrop-blur">
            Before · {new Date(note.createdAt).toLocaleDateString()}
          </div>
          <div className="absolute top-2.5 right-2.5 rounded-md bg-popover/90 px-2 py-0.5 text-xs font-medium text-popover-foreground backdrop-blur">Now</div>
          <div
            role="slider"
            aria-label="Before / after divider"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(split * 100)}
            tabIndex={0}
            className="pointer-events-auto absolute inset-y-0 w-4 -translate-x-1/2 cursor-ew-resize touch-none outline-none focus-visible:[&>span]:ring-3"
            style={{ left: `${split * 100}%` }}
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              drag(e);
            }}
            onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && drag(e)}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 0.1 : 0.02;
              if (e.key === 'ArrowLeft') setSplit((s) => Math.max(0, s - step));
              else if (e.key === 'ArrowRight') setSplit((s) => Math.min(1, s + step));
              else return;
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-primary ring-primary/40" />
            <span className="absolute top-1/2 left-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-background ring-primary/40" />
          </div>
        </>
      )}

      <div className="absolute" style={frame}>
        {!!note.strokes?.length && <Strokes note={note} />}
        {note.markers.map((m, i) => (
          <div key={i} className="note-marker" style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%` }}>
            {note.markers.length > 1 && (
              <span className="absolute -top-4 left-6 bg-primary px-1 font-mono text-xs font-bold text-primary-foreground">{i + 1}</span>
            )}
          </div>
        ))}
      </div>

      <div className="pointer-events-auto absolute bottom-2.5 left-2.5 flex max-w-[70%] items-start gap-2 rounded-lg border border-primary bg-popover/90 px-2.5 py-1.5 text-sm text-popover-foreground backdrop-blur">
        <span className="min-w-0 flex-1">
          <b>{comparing ? 'Compare' : 'Note view'}</b> {note.text.slice(0, 120)}
        </span>
        {canCompare && (
          <Button
            variant={comparing ? 'default' : 'outline'}
            size="xs"
            onClick={() => props.onCompare(!comparing)}
            title="Show the note's original screenshot beside the live view (V)"
            aria-pressed={comparing}
          >
            <Columns2 /> Compare
          </Button>
        )}
        <Button variant="ghost" size="icon-xs" onClick={props.onRealign} title="Back to the note's camera and frame" aria-label="Back to the note's view">
          <Crosshair />
        </Button>
        <Button variant="ghost" size="icon-xs" onClick={props.onClose} aria-label="Close note view">
          <X />
        </Button>
      </div>
    </div>
  );
}

/** The note's drawings, in the same frame as its screenshot. */
function Strokes({ note }: { note: Note }) {
  const vp = note.view?.viewport;
  const [w, h] = Array.isArray(vp) && vp.length === 2 && vp.every((n) => typeof n === 'number' && n > 0) ? (vp as [number, number]) : [1000, 1000];
  const s = Math.max(1, w / 1200);
  return (
    <svg className="absolute inset-0 size-full overflow-visible" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
      {note.strokes!.map((st, i) => {
        const d = strokePath(st, w, h, s);
        return (
          <g key={i} fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d={d} stroke="rgba(0,0,0,0.6)" strokeWidth={(STROKE_WIDTH + 3) * s} />
            <path d={d} stroke={st.color} strokeWidth={STROKE_WIDTH * s} />
          </g>
        );
      })}
    </svg>
  );
}
