// Edit review.config.json from the app. Only changed keys are sent, so hand-written keys the
// viewer doesn't know about stay in the file.

import { useState, type ReactNode } from 'react';
import { ChevronRight, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import type { ConfigPatch, ReviewConfig, ServerInfo } from '../../shared/types.ts';
import { BUILTIN_LABELS, isBuiltin } from '../viewer/lighting.ts';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';

const NUMBER_FIELDS = ['texelDensity', 'pixelsPerUnit', 'unitsPerMetre'] as const;
type NumberField = (typeof NUMBER_FIELDS)[number];

interface Form {
  name: string;
  author: string;
  texelDensity: string;
  pixelsPerUnit: string;
  unitsPerMetre: string;
  ignore: string[];
  /** Saved lighting presets to remove from the file. */
  dropLighting: string[];
  dropBloom: boolean;
}

function formFrom(c: ReviewConfig): Form {
  const num = (v: number | undefined) => (v === undefined ? '' : String(v));
  return {
    name: c.name ?? '',
    author: c.author ?? '',
    texelDensity: num(c.texelDensity),
    pixelsPerUnit: num(c.pixelsPerUnit),
    unitsPerMetre: num(c.unitsPerMetre),
    ignore: c.ignore ?? [],
    dropLighting: [],
    dropBloom: false,
  };
}

/** '' = not set; otherwise a positive number or an error. */
function parseNumber(raw: string): { value: number | null; error?: string } {
  if (!raw.trim()) return { value: null };
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? { value: n } : { value: null, error: 'Enter a number above 0, or leave empty' };
}

export function ConfigDialog(props: {
  info: ServerInfo;
  onClose: () => void;
  onSave: (patch: ConfigPatch) => Promise<void>;
}) {
  const { info } = props;
  const config = info.config;
  const [initial] = useState(() => formFrom(config));
  const [form, setForm] = useState(initial);
  const [newIgnore, setNewIgnore] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  const numbers = Object.fromEntries(NUMBER_FIELDS.map((k) => [k, parseNumber(form[k])])) as Record<NumberField, ReturnType<typeof parseNumber>>;
  const invalid = NUMBER_FIELDS.some((k) => numbers[k].error);

  const patch: ConfigPatch = {};
  if (form.name !== initial.name) patch.name = form.name.trim() || null;
  if (form.author !== initial.author) patch.author = form.author.trim() || null;
  for (const k of NUMBER_FIELDS) if (form[k] !== initial[k]) patch[k] = numbers[k].value;
  if (form.ignore.join('\n') !== initial.ignore.join('\n')) patch.ignore = form.ignore.length ? form.ignore : null;
  if (form.dropLighting.length) patch.lighting = Object.fromEntries(form.dropLighting.map((k) => [k, null]));
  if (form.dropBloom) patch.bloom = null;
  const dirty = Object.keys(patch).length > 0;

  const addIgnore = () => {
    const entry = newIgnore.trim().replace(/\\/g, '/').replace(/^\.?\/+|\/+$/g, '');
    if (entry && !form.ignore.includes(entry)) set({ ignore: [...form.ignore, entry] });
    setNewIgnore('');
  };

  const save = async () => {
    if (!dirty || invalid || saving) return;
    setSaving(true);
    setError(null);
    try {
      await props.onSave(patch);
      props.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  const savedLighting = Object.keys(config.lighting ?? {}).filter((k) => !form.dropLighting.includes(k));
  const savedBloom = config.bloom && !form.dropBloom ? config.bloom : null;

  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent className="max-h-[90vh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Project settings</DialogTitle>
          <DialogDescription>
            Saved to <code className="font-mono">{info.configFile}</code> in the reviewed folder, so everyone reviewing it gets the same settings.
          </DialogDescription>
        </DialogHeader>

        <form
          id="config-form"
          className="-mx-4 flex min-h-0 flex-col gap-5 overflow-y-auto px-4 pb-1"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Group title="Project">
            <Field id="cfg-name" label="Name" hint={`Shown at the top of the asset list. Empty uses the folder name (${info.root.split(/[\\/]/).pop()}).`}>
              <Input id="cfg-name" value={form.name} placeholder={info.root.split(/[\\/]/).pop()} onChange={(e) => set({ name: e.target.value })} />
            </Field>
            <Field
              id="cfg-author"
              label="Default author"
              hint={
                info.authorFromEnv
                  ? 'REVIEW_AUTHOR is set in this terminal, so it is used instead.'
                  : 'Name on notes and replies. Empty uses your OS user name. REVIEW_AUTHOR overrides it per person.'
              }
            >
              <Input id="cfg-author" value={form.author} placeholder="Your OS user name" onChange={(e) => set({ author: e.target.value })} />
            </Field>
          </Group>

          <Separator />

          <Group title="Scale">
            <div className="grid gap-4 sm:grid-cols-3">
              <NumberInput
                id="cfg-texel"
                label="Texel density"
                unit="px/m"
                placeholder="off"
                value={form.texelDensity}
                error={numbers.texelDensity.error}
                onChange={(v) => set({ texelDensity: v })}
              />
              <NumberInput
                id="cfg-ppu"
                label="Pixels per unit"
                unit="px"
                placeholder="32"
                value={form.pixelsPerUnit}
                error={numbers.pixelsPerUnit.error}
                onChange={(v) => set({ pixelsPerUnit: v })}
              />
              <NumberInput
                id="cfg-upm"
                label="Units per metre"
                placeholder="1"
                value={form.unitsPerMetre}
                error={numbers.unitsPerMetre.error}
                onChange={(v) => set({ unitsPerMetre: v })}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              <b className="font-medium text-foreground">Texel density</b> flags meshes more than about 1.4× off the target.{' '}
              <b className="font-medium text-foreground">Pixels per unit</b> sizes sprites next to meshes.{' '}
              <b className="font-medium text-foreground">Units per metre</b> is for models not authored in metres (100 for centimetres, 32 for Quake-style maps).
            </p>
          </Group>

          <Separator />

          <Group title="Ignored folders">
            <p className="-mt-1 text-xs text-muted-foreground">
              A folder name skips that folder anywhere in the project; a path like <code className="font-mono">exports/old</code> skips only that one.
            </p>
            {form.ignore.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {form.ignore.map((entry) => (
                  <Badge key={entry} variant="secondary" className="h-6 gap-1 pr-1 font-mono">
                    {entry}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      className="size-4 rounded-full"
                      aria-label={`Stop ignoring ${entry}`}
                      onClick={() => set({ ignore: form.ignore.filter((x) => x !== entry) })}
                    >
                      <X />
                    </Button>
                  </Badge>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <Input
                aria-label="Folder to ignore"
                className="font-mono"
                placeholder="reference"
                value={newIgnore}
                onChange={(e) => setNewIgnore(e.target.value)}
                onKeyDown={(e) => {
                  // Enter adds the entry rather than submitting the whole form.
                  if (e.key === 'Enter' && newIgnore.trim()) {
                    e.preventDefault();
                    addIgnore();
                  }
                }}
              />
              <Button type="button" variant="outline" onClick={addIgnore} disabled={!newIgnore.trim()}>
                <Plus /> Add
              </Button>
            </div>
            <Collapsible>
              <CollapsibleTrigger className="group flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                <ChevronRight className="size-3.5 transition-transform group-data-[state=open]:rotate-90" />
                Always skipped ({info.defaultIgnores.length})
              </CollapsibleTrigger>
              <CollapsibleContent className="pt-2 font-mono text-xs text-muted-foreground">{info.defaultIgnores.join('  ')}</CollapsibleContent>
            </Collapsible>
          </Group>

          <Separator />

          <Group title="Saved look">
            <p className="-mt-1 text-xs text-muted-foreground">
              Written by <b className="font-medium text-foreground">Save to project</b> in the inspector's Lighting and Bloom sections. Removing one here
              reverts it to the built-in values.
            </p>
            {!savedLighting.length && !savedBloom && <p className="text-xs text-muted-foreground italic">Nothing saved; the built-in lighting and bloom apply.</p>}
            <div className="flex flex-col">
              {savedLighting.map((name) => (
                <SavedRow
                  key={name}
                  label={isBuiltin(name) ? BUILTIN_LABELS[name] : name}
                  detail={isBuiltin(name) ? 'Lighting · built-in preset, edited' : 'Lighting · custom preset'}
                  action={isBuiltin(name) ? 'Revert' : 'Delete'}
                  onClick={() => set({ dropLighting: [...form.dropLighting, name] })}
                />
              ))}
              {savedBloom && (
                <SavedRow
                  label="Bloom"
                  detail={['strength', 'threshold', 'radius']
                    .filter((k) => savedBloom[k as keyof typeof savedBloom] !== undefined)
                    .map((k) => `${k} ${savedBloom[k as keyof typeof savedBloom]}`)
                    .join(' · ')}
                  action="Revert"
                  onClick={() => set({ dropBloom: true })}
                />
              )}
            </div>
          </Group>
        </form>

        <DialogFooter className="items-center">
          {error && <p className="mr-auto text-sm text-destructive">{error}</p>}
          {!error && dirty && <p className="mr-auto text-xs text-muted-foreground">Unsaved changes</p>}
          <Button type="button" variant="outline" onClick={props.onClose}>
            Cancel
          </Button>
          <Button type="submit" form="config-form" disabled={!dirty || invalid || saving}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Group(props: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{props.title}</h3>
      {props.children}
    </section>
  );
}

function Field(props: { id: string; label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={props.id}>{props.label}</Label>
      {props.children}
      {props.hint && <p className="text-xs text-muted-foreground">{props.hint}</p>}
    </div>
  );
}

function NumberInput(props: {
  id: string;
  label: string;
  unit?: string;
  placeholder: string;
  value: string;
  error?: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={props.id}>{props.label}</Label>
      <div className="relative">
        <Input
          id={props.id}
          type="number"
          min={0}
          step="any"
          inputMode="decimal"
          // No native spinner: it would sit on top of the unit.
          className={cn('tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none', props.unit && 'pr-11')}
          placeholder={props.placeholder}
          value={props.value}
          aria-invalid={!!props.error}
          title={props.error}
          onChange={(e) => props.onChange(e.target.value)}
        />
        {props.unit && (
          <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground">{props.unit}</span>
        )}
      </div>
      {props.error && <p className="text-xs text-destructive">{props.error}</p>}
    </div>
  );
}

function SavedRow(props: { label: string; detail: string; action: string; onClick: () => void }) {
  return (
    <div className="flex items-center gap-2 border-b py-1.5 last:border-0">
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm">{props.label}</div>
        <div className="truncate text-xs text-muted-foreground">{props.detail}</div>
      </div>
      <Button type="button" variant="ghost" size="sm" onClick={props.onClick}>
        {props.action === 'Delete' ? <Trash2 /> : <RotateCcw />} {props.action}
      </Button>
    </div>
  );
}
