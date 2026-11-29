import type { CSSProperties } from 'react';

/**
 * Where a note's screenshot sits over the live viewport once its view is restored, so its
 * markers and the before / after comparison line up even if the viewport size changed:
 * 3D cameras keep the vertical extent (the image scales with the viewport height), sprite and
 * stack views keep the pixel scale (the image keeps its size, centred).
 */
export function noteFrameStyle(viewport: unknown, pixelSpace: boolean): CSSProperties {
  const vp = Array.isArray(viewport) && viewport.length === 2 && viewport.every((n) => typeof n === 'number' && n > 0) ? viewport : null;
  if (!vp) return { inset: 0 };
  if (pixelSpace) return { left: '50%', top: '50%', width: vp[0], height: vp[1], transform: 'translate(-50%, -50%)' };
  return { left: '50%', top: 0, height: '100%', aspectRatio: `${vp[0]} / ${vp[1]}`, transform: 'translateX(-50%)' };
}
