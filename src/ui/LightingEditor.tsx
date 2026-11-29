import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import { Pencil, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import type { BloomSettings, LightRig } from '../../shared/types.ts';
import { BUILTIN_LABELS, BUILTIN_RIGS, cloneRig, isBuiltin, presetNameError, renameKey, type Lighting } from '../viewer/lighting.ts';
import type { Viewer, ViewerSettings } from '../viewer/Viewer.ts';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { ColorInput, ColorIntensity, Section, Slider } from './controls.tsx';
import { CheckField } from './Timeline.tsx';

const SOURCE_LABEL = {
  browser: 'Edited in this browser',
  project: 'Project default (review.config.json)',
  'built-in': 'Built-in',
} as const;

const MAX_ACCENTS = 6;

/**
 * Edits the active lighting preset. Changes are live and kept in this browser; "Save to
 * project" writes the preset to review.config.json so it becomes everyone's default.
 */
export function LightingEditor(props: {
  viewer: RefObject<Viewer | null>;
  settings: ViewerSettings;
  onViewer: (patch: Partial<ViewerSettings>) => void;
  onSaveProject: (preset: Lighting, rig: LightRig) => Promise<void>;
  onDeleteProject: (preset: Lighting) => Promise<void>;
  /** Rename the project copy of a preset in review.config.json. */
  onRenameProject: (from: Lighting, to: Lighting) => Promise<void>;
}) {
  const v = props.viewer.current;
  const [saving, setSaving] = useState(false);
  // The name field, when open: for a new preset or for renaming the active one.
  const [naming, setNaming] = useState<{ mode: 'new' | 'rename'; value: string } | null>(null);
  const preset = props.settings.lighting;
  // Switching presets closes the name field (a rename is always of the active preset).
  useEffect(() => setNaming(null), [preset]);
  if (!v) return null;
  const rig = v.rigFor(preset);
  const source = v.rigSource(preset);
  const hasProject = !!v.projectRigs[preset];
  const builtin = isBuiltin(preset);
  const nameError =
    naming === null ? null : presetNameError(naming.value, v.presetNames(), naming.mode === 'rename' ? preset : undefined);
  const isNew = source === 'browser' && !builtin && !hasProject;

  const update = (fn: (r: LightRig) => void) => {
    const next = cloneRig(rig);
    fn(next);
    props.onViewer({ lightRigs: { ...props.settings.lightRigs, [preset]: next } });
  };
  const dropBrowserEdits = () => {
    const { [preset]: _, ...rest } = props.settings.lightRigs;
    props.onViewer({ lightRigs: rest });
  };
  const createPreset = () => {
    if (naming === null || nameError) return;
    const name = naming.value.trim();
    // A new preset starts as a copy of whatever is active now.
    props.onViewer({ lighting: name, lightRigs: { ...props.settings.lightRigs, [name]: cloneRig(rig) } });
    setNaming(null);
  };
  const renamePreset = async () => {
    if (naming === null || nameError || builtin) return;
    const to = naming.value.trim();
    setSaving(true);
    try {
      // Project copy first: if writing the config fails, nothing is renamed.
      if (hasProject) await props.onRenameProject(preset, to);
      // Read the latest browser edits from the viewer (the await may have let them change).
      const rigs = props.viewer.current?.settings.lightRigs ?? props.settings.lightRigs;
      props.onViewer({ lighting: to, lightRigs: renameKey(rigs, preset, to) });
      setNaming(null);
    } finally {
      setSaving(false);
    }
  };
  const submitName = () => (naming?.mode === 'rename' ? renamePreset() : createPreset());
  const deletePreset = async () => {
    const where = hasProject ? ' from this browser and from review.config.json' : '';
    if (!confirm(`Delete the "${preset}" lighting preset${where}?`)) return;
    const { [preset]: _, ...rest } = props.settings.lightRigs;
    props.onViewer({ lighting: 'studio', lightRigs: rest });
    if (hasProject) await props.onDeleteProject(preset);
  };

  const badge = <SourceBadge source={source} isNew={isNew} />;

  return (
    <Section
      id="lighting"
      title={
        <span className="flex min-w-0 items-center gap-1.5">
          Lighting <span className="truncate font-medium tracking-normal text-foreground normal-case">· {builtin ? BUILTIN_LABELS[preset] : preset}</span>
        </span>
      }
      extra={badge}
    >
      <p className="text-xs text-muted-foreground">
        {isNew ? 'Custom preset, only in this browser until saved to the project' : SOURCE_LABEL[source]}
      </p>

      <Slider label="Exposure" min={0.1} max={3} step={0.05} value={rig.exposure} onChange={(x) => update((r) => (r.exposure = x))} />
      <Slider label="Reflections" min={0} max={2} step={0.01} value={rig.environment} onChange={(x) => update((r) => (r.environment = x))} />
      <ColorIntensity
        label="Ambient"
        color={rig.ambient.color}
        intensity={rig.ambient.intensity}
        max={5}
        onColor={(c) => update((r) => (r.ambient.color = c))}
        onIntensity={(x) => update((r) => (r.ambient.intensity = x))}
      />
      <div className="flex items-end gap-2">
        <ColorInput value={rig.hemisphere.sky} title="Sky colour" onChange={(c) => update((r) => (r.hemisphere.sky = c))} />
        <ColorInput value={rig.hemisphere.ground} title="Ground colour" onChange={(c) => update((r) => (r.hemisphere.ground = c))} />
        <Slider
          className="flex-1"
          label="Sky / ground fill"
          min={0}
          max={5}
          step={0.05}
          value={rig.hemisphere.intensity}
          onChange={(x) => update((r) => (r.hemisphere.intensity = x))}
        />
      </div>

      <LightCard
        title="Key light"
        subtitle="sun / moon"
        extra={
          <CheckField id="key-shadows" checked={rig.key.shadows} onChange={(x) => update((r) => (r.key.shadows = x))}>
            shadows
          </CheckField>
        }
      >
        <ColorIntensity
          label="Intensity"
          color={rig.key.color}
          intensity={rig.key.intensity}
          max={10}
          onColor={(c) => update((r) => (r.key.color = c))}
          onIntensity={(x) => update((r) => (r.key.intensity = x))}
        />
        <Slider label="Direction" unit="°" min={0} max={359} step={1} value={rig.key.azimuth} onChange={(x) => update((r) => (r.key.azimuth = x))} />
        <Slider label="Height" unit="°" min={0} max={90} step={1} value={rig.key.elevation} onChange={(x) => update((r) => (r.key.elevation = x))} />
      </LightCard>

      {rig.accents.map((a, i) => (
        <LightCard
          key={i}
          title={`Accent ${i + 1}`}
          subtitle="point light"
          extra={
            <Button variant="ghost" size="icon-xs" title="Remove this light" aria-label={`Remove accent ${i + 1}`} onClick={() => update((r) => r.accents.splice(i, 1))}>
              <X />
            </Button>
          }
        >
          <ColorIntensity
            label="Intensity"
            color={a.color}
            intensity={a.intensity}
            max={40}
            step={0.5}
            onColor={(c) => update((r) => (r.accents[i].color = c))}
            onIntensity={(x) => update((r) => (r.accents[i].intensity = x))}
          />
          <Slider label="Direction" unit="°" min={0} max={359} step={1} value={a.azimuth} onChange={(x) => update((r) => (r.accents[i].azimuth = x))} />
          <Slider label="Height" unit="°" min={-30} max={90} step={1} value={a.elevation} onChange={(x) => update((r) => (r.accents[i].elevation = x))} />
          <Slider
            label="Distance (× asset size)"
            min={0.5}
            max={6}
            step={0.1}
            value={a.distance}
            onChange={(x) => update((r) => (r.accents[i].distance = x))}
          />
        </LightCard>
      ))}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          size="sm"
          disabled={rig.accents.length >= MAX_ACCENTS}
          onClick={() =>
            update((r) => r.accents.push({ color: '#ff2bd6', intensity: 6, azimuth: (r.accents.length * 120) % 360, elevation: 20, distance: 2 }))
          }
        >
          <Plus /> Accent light
        </Button>
        <CheckField id="tone-mapping" checked={rig.toneMapping} onChange={(x) => update((r) => (r.toneMapping = x))}>
          tone mapping
        </CheckField>
      </div>
      <p className="text-xs text-muted-foreground">
        Direction 0° is the front (facing the default camera), 90° the right. Accent lights at negative height light from below, like street neon.
      </p>

      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={saving || source === 'project'}
          title="Write this preset to review.config.json so it's the default for everyone using this folder"
          onClick={async () => {
            setSaving(true);
            try {
              await props.onSaveProject(preset, rig);
              dropBrowserEdits();
            } finally {
              setSaving(false);
            }
          }}
        >
          <Save /> {saving ? 'Saving…' : 'Save to project'}
        </Button>
        {source === 'browser' && (builtin || hasProject) && (
          <Button size="sm" variant="outline" onClick={dropBrowserEdits} title="Drop this browser's edits">
            <RotateCcw /> Revert to {hasProject ? 'project' : 'built-in'}
          </Button>
        )}
        {builtin && source !== 'browser' && hasProject && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => props.onViewer({ lightRigs: { ...props.settings.lightRigs, [preset]: cloneRig(BUILTIN_RIGS[preset]) } })}
            title="Load the built-in values to edit (Save to project to make them the default again)"
          >
            Start from built-in
          </Button>
        )}
      </div>

      {naming === null ? (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setNaming({ mode: 'new', value: '' })}
            title="Create a new preset starting from the current lighting"
          >
            <Plus /> New preset
          </Button>
          {!builtin && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setNaming({ mode: 'rename', value: preset })}
              title={hasProject ? 'Rename this preset here and in review.config.json' : 'Rename this custom preset'}
            >
              <Pencil /> Rename
            </Button>
          )}
          {!builtin && (
            <Button size="sm" variant="destructive" onClick={deletePreset} title="Delete this custom preset">
              <Trash2 /> Delete preset
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2 rounded-lg border p-2">
          <Input
            autoFocus
            className="h-8"
            placeholder="Preset name, e.g. rainy alley"
            aria-label={naming.mode === 'rename' ? `New name for ${preset}` : 'Name for the new preset'}
            value={naming.value}
            aria-invalid={naming.value.trim() !== '' && !!nameError}
            onFocus={(e) => naming.mode === 'rename' && e.target.select()}
            onChange={(e) => setNaming({ ...naming, value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submitName();
              if (e.key === 'Escape') setNaming(null);
            }}
          />
          {naming.value.trim() !== '' && naming.value.trim() !== preset && nameError && <p className="text-xs text-destructive">{nameError}</p>}
          <div className="flex items-center gap-2">
            <Button size="sm" disabled={!!nameError || saving} onClick={submitName}>
              {naming.mode === 'rename' ? (saving ? 'Renaming…' : 'Rename') : 'Create'}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setNaming(null)}>
              Cancel
            </Button>
            <span className="text-xs text-muted-foreground">
              {naming.mode === 'rename'
                ? hasProject
                  ? 'Also renames it in review.config.json.'
                  : 'Only in this browser.'
                : `Starts as a copy of ${builtin ? BUILTIN_LABELS[preset] : preset}.`}
            </span>
          </div>
        </div>
      )}
    </Section>
  );
}

type Source = keyof typeof SOURCE_LABEL;

function SourceBadge({ source, isNew }: { source: Source; isNew?: boolean }) {
  return source === 'browser' ? (
    <Badge variant="outline" className="border-warning text-warning">
      {isNew ? 'new' : 'edited'}
    </Badge>
  ) : source === 'project' ? (
    <Badge variant="outline" className="border-success text-success">
      project
    </Badge>
  ) : (
    <Badge variant="outline">built-in</Badge>
  );
}

/**
 * Bloom strength / threshold / radius. Like lighting: edits are live and kept in this browser,
 * "Save to project" writes them to review.config.json as everyone's default.
 */
export function BloomEditor(props: {
  viewer: RefObject<Viewer | null>;
  /** Re-render when the viewer's settings change. */
  settings: ViewerSettings;
  onViewer: (patch: Partial<ViewerSettings>) => void;
  /** Current project values (review.config.json `bloom`), if any. */
  project: Partial<BloomSettings> | undefined;
  onSaveProject: (bloom: BloomSettings) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const v = props.viewer.current;
  if (!v) return null;
  const b = v.bloomValues();
  const source = v.bloomSource();
  const hasProject = !!props.project && Object.keys(props.project).length > 0;
  // Edits always store all three values, so the browser copy is complete on its own.
  const edit = (patch: Partial<BloomSettings>) => {
    const next = { ...b, ...patch };
    props.onViewer({ bloomStrength: next.strength, bloomThreshold: next.threshold, bloomRadius: next.radius });
  };
  const dropBrowserEdits = () => props.onViewer({ bloomStrength: undefined, bloomThreshold: undefined, bloomRadius: undefined });

  return (
    <Section id="bloom" title="Bloom" extra={<SourceBadge source={source} />}>
      <p className="text-xs text-muted-foreground">{SOURCE_LABEL[source]}</p>
      <Slider label="Strength" min={0} max={3} step={0.05} value={b.strength} onChange={(x) => edit({ strength: x })} />
      <Slider label="Threshold" min={0} max={2} step={0.05} value={b.threshold} onChange={(x) => edit({ threshold: x })} />
      <Slider label="Radius" min={0} max={1} step={0.05} value={b.radius} onChange={(x) => edit({ radius: x })} />
      <p className="text-xs text-muted-foreground">
        Only pixels brighter than the threshold glow. Emissive materials above 1.0 (Blender Emission Strength &gt; 1) bloom; unlit sprites top out
        at 1.0, so lower the threshold to make sprite neon glow.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={saving || source === 'project'}
          title="Write these bloom values to review.config.json so they're the default for everyone using this folder"
          onClick={async () => {
            setSaving(true);
            try {
              await props.onSaveProject(b);
              dropBrowserEdits();
            } finally {
              setSaving(false);
            }
          }}
        >
          <Save /> {saving ? 'Saving…' : 'Save to project'}
        </Button>
        {source === 'browser' && (
          <Button size="sm" variant="outline" onClick={dropBrowserEdits} title="Drop this browser's edits">
            <RotateCcw /> Revert to {hasProject ? 'project' : 'built-in'}
          </Button>
        )}
      </div>
    </Section>
  );
}

function LightCard(props: { title: string; subtitle: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5 rounded-lg border bg-muted/40 p-2.5">
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium">{props.title}</span>
        <span className="text-xs text-muted-foreground">{props.subtitle}</span>
        <span className="flex-1" />
        {props.extra}
      </div>
      {props.children}
    </div>
  );
}
