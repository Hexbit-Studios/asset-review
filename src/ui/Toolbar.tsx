import type { ReactNode } from 'react';
import { Bone, Camera, ChevronDown, Eye, Focus, Grid3x3, MessageSquarePlus, Orbit, PersonStanding, Sparkles, SquareDashed, Lightbulb, Grip } from 'lucide-react';
import { backgroundCss, type Background, type ViewPreset, type ViewerSettings } from '../viewer/Viewer.ts';
import type { DisplayMode } from '../viewer/content.ts';
import { BUILTIN_LABELS, isBuiltin } from '../viewer/lighting.ts';
import { Button } from '@/components/ui/button';
import { Toggle } from '@/components/ui/toggle';
import { Kbd } from '@/components/ui/kbd';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { AppSelect, Hint } from './controls.tsx';

const PRESETS: [ViewPreset, string][] = [
  ['front', '1 · Front'],
  ['back', '2 · Back'],
  ['left', '3 · Left'],
  ['right', '4 · Right'],
  ['top', '5 · Top'],
  ['iso', '6 · Iso'],
  ['game', '7 · Game'],
];

const BACKGROUNDS: [Background, string][] = [
  ['checker', 'Checker'],
  ['dark', 'Dark'],
  ['mid', 'Mid grey'],
  ['light', 'Light'],
  ['green', 'Green'],
  ['magenta', 'Magenta'],
];

/** A small sample of a viewport background. */
function Swatch({ bg }: { bg: Background }) {
  // The real checker is too subtle to read at this size, so its swatch gets more contrast.
  const background = bg === 'checker' ? 'repeating-conic-gradient(#8b8b96 0% 25%, #4a4a55 0% 50%) 50% / 8px 8px' : backgroundCss(bg);
  return <span className="size-4 shrink-0 rounded-sm border border-foreground/20" style={{ background }} />;
}

interface Overlay {
  label: string;
  keys: string;
  detail?: string;
  icon: ReactNode;
  on: boolean;
  toggle: () => void;
}

/**
 * Viewport controls. They come in clusters (camera, look, model display, sprite display,
 * overlays) that wrap as whole units when the viewport is very narrow, so a cluster never
 * splits across rows. Below about 46rem (a 1280 px window with both side panels open) the
 * overlay toggles fold into one menu and the note button drops its key cap, which keeps
 * everything on one row. Capture and note stay pinned top-right; app-level buttons (theme,
 * project settings, help) live in the asset list header.
 */
export function Toolbar(props: {
  settings: ViewerSettings;
  kind: string | null;
  background: Background;
  onBackground: (bg: Background) => void;
  lightingPresets: string[];
  onChange: (p: Partial<ViewerSettings>) => void;
  onPreset: (p: ViewPreset) => void;
  onFrame: () => void;
  onNote: () => void;
  onScreenshot: () => void;
}) {
  const { settings: s, kind, onChange } = props;
  const isModel = kind === 'model';
  const isPixel = kind === 'sprite' || kind === 'stack';
  const overlays: Overlay[] = [
    { label: 'Bloom', keys: 'E', detail: 'HDR bloom on emissive / neon.', icon: <Sparkles />, on: s.bloom, toggle: () => onChange({ bloom: !s.bloom }) },
    ...(kind !== 'sprite'
      ? [
          { label: 'Grid', keys: 'G', icon: <Grid3x3 />, on: s.grid, toggle: () => onChange({ grid: !s.grid }) },
          { label: 'Human', keys: 'H', detail: '1.75 m figure for scale.', icon: <PersonStanding />, on: s.human, toggle: () => onChange({ human: !s.human }) },
        ]
      : []),
    ...(isModel ? [{ label: 'Skeleton', keys: 'X', icon: <Bone />, on: s.skeleton, toggle: () => onChange({ skeleton: !s.skeleton }) }] : []),
  ];
  const canFold = overlays.length > 1;

  return (
    <div className="@container/toolbar flex items-start gap-2 border-b bg-card px-2 py-1.5">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1.5">
        <Cluster>
          <AppSelect
            title="Camera: frame the asset (F) or a preset view (1–7)"
            value=""
            placeholder={<Focus />}
            onChange={(v) => (v === 'frame' ? props.onFrame() : props.onPreset(v as ViewPreset))}
            options={[
              { value: 'frame', label: 'F · Frame asset' },
              ...(kind !== 'sprite' ? PRESETS.map(([p, label]) => ({ value: p, label })) : []),
            ]}
          />
          {isModel && (
            <>
              <ToolToggle on={s.ortho} onClick={() => onChange({ ortho: !s.ortho })} label="Orthographic" keys="O" icon={<SquareDashed />} />
              <ToolToggle
                on={s.orbit}
                onClick={() => onChange({ orbit: !s.orbit })}
                label="Orbit"
                keys="C"
                detail="Circle the camera around the model. Drag to look around; it resumes when you let go."
                icon={<Orbit />}
              />
            </>
          )}
        </Cluster>

        <Cluster divider>
          <AppSelect
            title="Lighting (L)"
            value={s.lighting}
            onChange={(v) => onChange({ lighting: v })}
            options={props.lightingPresets.map((p) =>
              isBuiltin(p) ? { value: p, label: BUILTIN_LABELS[p] } : { value: p, label: p, group: 'Custom' },
            )}
          />
          <AppSelect
            title={`Background for ${kind === 'model' || !kind ? '3D models' : '2D art'} (B)`}
            value={props.background}
            display={<Swatch bg={props.background} />}
            onChange={(v) => props.onBackground(v as Background)}
            options={BACKGROUNDS.map(([bg, label]) => ({
              value: bg,
              label: (
                <>
                  <Swatch bg={bg} /> {label}
                </>
              ),
            }))}
          />
        </Cluster>

        {isModel && (
          <Cluster divider>
            <AppSelect
              title="Display (M)"
              value={s.display}
              onChange={(v) => onChange({ display: v as DisplayMode })}
              options={[
                { value: 'shaded', label: 'Shaded' },
                { value: 'albedo', label: 'Albedo' },
                { value: 'wireframe', label: 'Wireframe' },
                { value: 'checker', label: 'UV checker' },
                { value: 'normals', label: 'Normals' },
              ]}
            />
            <AppSelect
              title="Pixelate: render at low resolution with nearest upscaling"
              value={String(s.pixelate)}
              display={
                <>
                  <Grip className={cn(!s.pixelate && 'text-muted-foreground')} />
                  {s.pixelate ? `÷${s.pixelate}` : null}
                </>
              }
              onChange={(v) => onChange({ pixelate: Number(v) })}
              options={[{ value: '0', label: 'Full res' }, ...[2, 3, 4, 6, 8].map((n) => ({ value: String(n), label: `Pixelate ÷${n}` }))]}
            />
          </Cluster>
        )}

        {isPixel && (
          <Cluster divider>
            <AppSelect
              title="Screen pixels per sprite pixel (wheel, +/-)"
              value={String(s.spriteScale)}
              onChange={(v) => onChange({ spriteScale: Number(v) })}
              options={Array.from(new Set([1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 48, 64, s.spriteScale]))
                .sort((a, b) => a - b)
                .map((n) => ({ value: String(n), label: `${n}× zoom` }))}
            />
            <ToolToggle
              on={s.spriteNative}
              onClick={() => onChange({ spriteNative: !s.spriteNative })}
              label="Native px"
              detail="Render at native sprite resolution (pixel-perfect), else smooth at screen resolution."
              icon={<Grip />}
            />
            <ToolToggle on={s.litSprites} onClick={() => onChange({ litSprites: !s.litSprites })} label="Lit" detail="Let scene lighting affect sprites." icon={<Lightbulb />} />
          </Cluster>
        )}

        <Cluster divider className={cn(canFold && '@max-[46rem]/toolbar:hidden')}>
          {overlays.map((o) => (
            <ToolToggle key={o.label} on={o.on} onClick={o.toggle} label={o.label} keys={o.keys} detail={o.detail} icon={o.icon} />
          ))}
        </Cluster>
        {canFold && (
          <Cluster divider className="@min-[46rem]/toolbar:hidden">
            <OverlayMenu overlays={overlays} />
          </Cluster>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <Hint label="Screenshot" keys="P" detail="Saved to .review/shots and copied to the clipboard.">
          <Button variant="outline" size="icon-sm" onClick={props.onScreenshot} aria-label="Screenshot">
            <Camera />
          </Button>
        </Hint>
        <Hint label="New note" keys="N" detail="Captures the viewport now, with a marker at the cursor.">
          <Button size="sm" onClick={props.onNote}>
            <MessageSquarePlus /> Note <Kbd className="bg-primary-foreground/20 text-primary-foreground @max-[46rem]/toolbar:hidden">N</Kbd>
          </Button>
        </Hint>
      </div>
    </div>
  );
}

/** A group of related controls that wraps as one unit; `divider` draws a rule before it. */
function Cluster(props: { divider?: boolean; className?: string; children: ReactNode }) {
  return <div className={cn('flex items-center gap-1', props.divider && 'border-l pl-1.5', props.className)}>{props.children}</div>;
}

/** The overlay toggles folded into one menu, for narrow toolbars. Shows how many are on. */
function OverlayMenu({ overlays }: { overlays: Overlay[] }) {
  const on = overlays.filter((o) => o.on).length;
  return (
    <DropdownMenu modal={false}>
      <Hint label="Overlays" detail={overlays.map((o) => `${o.label} (${o.keys})`).join(' · ')}>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="gap-1 px-1.5" aria-label="Overlays">
            <Eye />
            {on > 0 && <span className="text-xs tabular-nums">{on}</span>}
            <ChevronDown className="text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent align="start" onCloseAutoFocus={(e) => e.preventDefault()}>
        <DropdownMenuLabel>Overlays</DropdownMenuLabel>
        {overlays.map((o) => (
          <DropdownMenuCheckboxItem key={o.label} checked={o.on} onCheckedChange={o.toggle} onSelect={(e) => e.preventDefault()}>
            {o.icon} {o.label}
            <Kbd className="ml-auto">{o.keys}</Kbd>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Icon toggle; its name, shortcut and detail show in a tooltip. */
function ToolToggle(props: { on: boolean; onClick: () => void; label: string; keys?: string; detail?: string; icon: ReactNode }) {
  return (
    <Hint label={props.label} keys={props.keys} detail={props.detail}>
      <Toggle variant="outline" size="sm" className="size-7 min-w-7 px-0" pressed={props.on} onPressedChange={props.onClick} aria-label={props.label}>
        {props.icon}
      </Toggle>
    </Hint>
  );
}
