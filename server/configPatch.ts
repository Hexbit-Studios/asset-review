// Validation for PATCH /api/config. Only keys the viewer knows are written; everything else in
// review.config.json is left alone. A key set to null (or emptied) is removed from the file.

import type { ConfigPatch } from '../shared/types.ts';

export class ConfigError extends Error {}

const TEXT_KEYS = ['name', 'author'] as const;
const NUMBER_KEYS = ['texelDensity', 'pixelsPerUnit', 'unitsPerMetre'] as const;

export function sanitizeConfigPatch(body: any): ConfigPatch {
  const patch: ConfigPatch = {};
  if (!body || typeof body !== 'object') return patch;

  for (const k of TEXT_KEYS) {
    if (!(k in body)) continue;
    const v = body[k];
    if (v === null) patch[k] = null;
    else if (typeof v === 'string') patch[k] = v.trim() || null;
    else throw new ConfigError(`${k} must be text`);
  }

  for (const k of NUMBER_KEYS) {
    if (!(k in body)) continue;
    const v = body[k];
    if (v === null) patch[k] = null;
    else if (typeof v === 'number' && Number.isFinite(v) && v > 0) patch[k] = v;
    else throw new ConfigError(`${k} must be a positive number`);
  }

  if ('ignore' in body) {
    const v = body.ignore;
    if (v === null) patch.ignore = null;
    else if (Array.isArray(v) && v.every((s) => typeof s === 'string')) {
      // Folder names or root-relative path prefixes, as isIgnored() matches them.
      const list = [...new Set(v.map((s: string) => s.trim().replace(/\\/g, '/').replace(/^\.?\/+|\/+$/g, '')).filter(Boolean))];
      if (list.some((s) => s.split('/').includes('..'))) throw new ConfigError('ignore entries must stay inside the project');
      patch.ignore = list.length ? list : null;
    } else throw new ConfigError('ignore must be a list of folder names or paths');
  }

  if (body.lighting && typeof body.lighting === 'object') patch.lighting = body.lighting;

  if (body.bloom === null) patch.bloom = null;
  else if (body.bloom && typeof body.bloom === 'object') {
    const bloom: Record<string, number> = {};
    for (const k of ['strength', 'threshold', 'radius'])
      if (typeof body.bloom[k] === 'number' && Number.isFinite(body.bloom[k])) bloom[k] = body.bloom[k];
    if (Object.keys(bloom).length) patch.bloom = bloom;
  }

  return patch;
}
