import { describe, expect, it } from 'vitest';
import { describeStroke, sanitizeStrokes, strokePath } from '../shared/strokes.ts';

describe('note strokes', () => {
  it('keeps well-formed strokes only', () => {
    const out = sanitizeStrokes([
      { tool: 'arrow', color: '#FF2BD6', points: [[0.1, 0.2], [0.3, 0.4], [0.9, 0.9]] },
      { tool: 'ellipse', color: 'red', points: [[0, 0], [1, 1]] },
      { tool: 'laser', color: '#ffffff', points: [[0, 0], [1, 1]] },
      { tool: 'freehand', color: '#ffffff', points: [[0.5, 0.5], ['x', 1], [0.123456, 0.6]] },
      { tool: 'freehand', color: '#ffffff', points: [[0.5, 0.5]] },
      null,
    ]);
    expect(out).toEqual([
      { tool: 'arrow', color: '#ff2bd6', points: [[0.1, 0.2], [0.3, 0.4]] },
      { tool: 'freehand', color: '#ffffff', points: [[0.5, 0.5], [0.1235, 0.6]] },
    ]);
    expect(sanitizeStrokes('nope')).toEqual([]);
  });

  it('builds path data in image pixels', () => {
    expect(strokePath({ tool: 'freehand', color: '#ffffff', points: [[0, 0], [0.5, 0.5], [1, 0]] }, 200, 100)).toBe('M0 0L100 50L200 0');
    // Ellipse from its bounding box: two half arcs around the centre (100, 50), radii 50 × 25.
    expect(strokePath({ tool: 'ellipse', color: '#ffffff', points: [[0.25, 0.25], [0.75, 0.75]] }, 200, 100)).toBe(
      'M50 50A50 25 0 1 0 150 50A50 25 0 1 0 50 50Z',
    );
    // Arrow: the shaft, then two barbs ending at the head.
    const arrow = strokePath({ tool: 'arrow', color: '#ffffff', points: [[0, 0.5], [1, 0.5]] }, 200, 100);
    expect(arrow.startsWith('M0 50L200 50M')).toBe(true);
    expect(arrow.match(/L200 50/g)).toHaveLength(3);
  });

  it('describes strokes for the CLI', () => {
    expect(describeStroke({ tool: 'arrow', color: '#ffd400', points: [[0.1, 0.2], [0.3, 0.4]] })).toBe('arrow (0.100, 0.200) → (0.300, 0.400) #ffd400');
    expect(describeStroke({ tool: 'freehand', color: '#ffffff', points: [[0, 0], [0.5, 0.5], [1, 1]] })).toBe(
      'freehand 3 points from (0.000, 0.000) to (1.000, 1.000) #ffffff',
    );
  });
});
