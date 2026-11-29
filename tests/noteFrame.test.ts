import { describe, expect, it } from 'vitest';
import { noteFrameStyle } from '../src/ui/noteFrame.ts';

describe('note frame', () => {
  it('scales 3D views with the viewport height', () => {
    expect(noteFrameStyle([1200, 800], false)).toMatchObject({ height: '100%', aspectRatio: '1200 / 800', left: '50%' });
  });
  it('keeps sprite views at their pixel size, centred', () => {
    expect(noteFrameStyle([1200, 800], true)).toMatchObject({ width: 1200, height: 800, left: '50%', top: '50%' });
  });
  it('covers the viewport for notes without a recorded size', () => {
    expect(noteFrameStyle(undefined, false)).toEqual({ inset: 0 });
    expect(noteFrameStyle(['a', 2], true)).toEqual({ inset: 0 });
  });
});
