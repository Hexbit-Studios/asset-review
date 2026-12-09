import { Fragment } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Kbd } from '@/components/ui/kbd';

/**
 * Each shortcut is a list of alternatives; each alternative is the keys pressed together
 * (shown as separate caps joined by +) or in sequence (a string with spaces, shown as caps
 * side by side, e.g. "← →").
 */
type Shortcut = [keys: string[], description: string];

const SECTIONS: [title: string, shortcuts: Shortcut[]][] = [
  [
    'Review',
    [
      [['N'], 'New note: screenshot now, marker at the cursor'],
      [['P'], 'Screenshot to .review/shots and the clipboard'],
      [['V'], 'Compare the note being viewed: before vs now'],
      [['A'], 'Mark the asset approved'],
      [['W'], 'Mark the asset needs work'],
      [['↑ ↓', 'J K'], 'Previous / next asset'],
    ],
  ],
  [
    'Playback',
    [
      [['Space'], 'Play / pause (stacks: turntable)'],
      [['← →', ', .'], 'Step a frame (stacks: 22.5°)'],
      [['Shift+← →', 'Home End'], 'First / last frame'],
      [['[ ]'], 'Previous / next clip'],
      [['R'], 'Play the clip in place / with root travel'],
    ],
  ],
  [
    'Camera',
    [
      [['F'], 'Frame the asset'],
      [['1 2 3 4 5 6 7'], 'Front, back, left, right, top, iso, game'],
      [['O'], 'Orthographic (models)'],
      [['C'], 'Orbit around the model'],
      [['Wheel', '+ −'], 'Sprite zoom in whole-pixel steps'],
    ],
  ],
  [
    'Look',
    [
      [['L', 'Shift+L'], 'Cycle lighting presets'],
      [['B', 'Shift+B'], 'Cycle background (3D and 2D remember their own)'],
      [['M', 'Shift+M'], 'Cycle display: shaded, albedo, wireframe, UV checker, normals'],
      [['E'], 'Bloom'],
      [['G'], 'Grid'],
      [['H'], '1.75 m human for scale'],
      [['X'], 'Skeleton'],
      [['U'], 'Onion skin (sprites)'],
      [['S'], 'Whole sheet with frame grid (sprites)'],
    ],
  ],
  [
    'App',
    [
      [['T'], 'Interface theme: auto, light, dark'],
      [['?'], 'This help'],
      [['Esc'], 'Close the note view or a dialog'],
    ],
  ],
];

function Keys({ combo }: { combo: string }) {
  // "Shift+← →" → Shift + ← →; "J K" → J K
  const [mod, rest] = combo.includes('+') && combo.length > 1 && !combo.startsWith('+') ? combo.split('+') : [null, combo];
  return (
    <span className="inline-flex items-center gap-0.5">
      {mod && (
        <>
          <Kbd>{mod}</Kbd>
          <span className="text-xs text-muted-foreground">+</span>
        </>
      )}
      {rest.split(' ').map((k, i) => (
        <Kbd key={i}>{k}</Kbd>
      ))}
    </span>
  );
}

export function HelpOverlay({ onClose }: { onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Shortcuts</DialogTitle>
          <DialogDescription>
            Drop files or folders anywhere to copy them into <code className="font-mono">_inbox/</code>. Notes live in{' '}
            <code className="font-mono">.review/notes</code>, screenshots in <code className="font-mono">.review/shots</code>.
          </DialogDescription>
        </DialogHeader>
        <div className="gap-x-8 sm:columns-2">
          {SECTIONS.map(([title, shortcuts]) => (
            <section key={title} className="mb-5 flex break-inside-avoid flex-col gap-1.5 last:mb-0">
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
              <dl className="flex flex-col text-sm">
                {shortcuts.map(([keys, desc]) => (
                  <div key={desc} className="flex items-baseline justify-between gap-4 border-b border-border/60 py-1.5 last:border-0">
                    <dt className="order-last flex shrink-0 flex-wrap items-center justify-end gap-1 whitespace-nowrap">
                      {keys.map((k, i) => (
                        <Fragment key={k}>
                          {i > 0 && <span className="text-xs text-muted-foreground">or</span>}
                          <Keys combo={k} />
                        </Fragment>
                      ))}
                    </dt>
                    <dd>{desc}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
