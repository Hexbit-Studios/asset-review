import { useState, type RefObject } from 'react';
import { RotateCcw } from 'lucide-react';
import type { Viewer } from '../viewer/Viewer.ts';
import { ModelContent } from '../viewer/content.ts';
import { getMorph, resetMorphs, setMorph } from '../viewer/morphs.ts';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Section, Slider } from './controls.tsx';

/**
 * Morph target (shape key) sliders, per object. Weights are part of the view, so a note
 * restores the exact shape; they aren't remembered between assets.
 */
export function MorphEditor(props: { viewer: RefObject<Viewer | null> }) {
  // The weights live on the meshes; bump to re-read them after a change.
  const [, setTick] = useState(0);
  const c = props.viewer.current?.content;
  if (!(c instanceof ModelContent) || !c.morphs.length) return null;
  const pb = c.playback.state();
  const clipName = pb.clips[pb.clip]?.name;
  const driven = (clipName && c.morphsByClip.get(clipName)) || new Set<string>();
  const rerender = () => setTick((t) => t + 1);
  const changed = c.morphs.some((g) => g.targets.some((_, i) => Math.abs(getMorph(g, i) - g.defaults[i]) > 1e-4));

  return (
    <Section id="morphs" title="Morph targets">
      <div className="flex max-h-80 flex-col gap-3 overflow-y-auto pr-1">
        {c.morphs.map((g) => (
          <div key={g.id} className="flex flex-col gap-2.5">
            {(c.morphs.length > 1 || driven.has(g.id)) && (
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-medium" title={g.id}>
                  {g.id}
                </span>
                {driven.has(g.id) && (
                  <Badge variant="outline" title={`The "${clipName}" clip sets these weights every frame`}>
                    animated by {clipName}
                  </Badge>
                )}
              </div>
            )}
            {g.targets.map((name, i) => (
              <Slider
                key={i}
                label={name}
                min={0}
                max={1}
                step={0.01}
                value={Math.round(getMorph(g, i) * 100) / 100}
                onChange={(x) => {
                  setMorph(g, i, x);
                  rerender();
                }}
              />
            ))}
          </div>
        ))}
      </div>
      {driven.size > 0 && (
        <p className="text-xs text-muted-foreground">
          The current clip animates some of these weights, so it overrides their sliders. Pick a clip that doesn't, or a model without clips, to
          pose them by hand.
        </p>
      )}
      <div>
        <Button
          size="sm"
          variant="outline"
          disabled={!changed}
          onClick={() => {
            resetMorphs(c.morphs);
            rerender();
          }}
          title="Back to the weights stored in the file"
        >
          <RotateCcw /> Reset all
        </Button>
      </div>
    </Section>
  );
}
