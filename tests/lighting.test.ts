import { describe, expect, it } from 'vitest';
import { BUILTIN_PRESETS, isBuiltin, presetNameError, renameKey } from '../src/viewer/lighting.ts';

describe('lighting presets', () => {
  it('validates new preset names', () => {
    const existing = [...BUILTIN_PRESETS, 'Rainy alley'];
    expect(presetNameError('Club interior', existing)).toBeNull();
    expect(presetNameError('   ', existing)).toMatch(/name/);
    expect(presetNameError('night', existing)).toMatch(/exists/);
    expect(presetNameError('rainy ALLEY ', existing)).toMatch(/exists/);
    expect(presetNameError('x'.repeat(41), existing)).toMatch(/40/);
  });
  it('validates a rename against the other presets', () => {
    const existing = [...BUILTIN_PRESETS, 'Rainy alley', 'Club'];
    expect(presetNameError('Wet alley', existing, 'Rainy alley')).toBeNull();
    // A change of case only is allowed, keeping the same name is not.
    expect(presetNameError('rainy alley', existing, 'Rainy alley')).toBeNull();
    expect(presetNameError('Rainy alley ', existing, 'Rainy alley')).toMatch(/already its name/);
    expect(presetNameError('club', existing, 'Rainy alley')).toMatch(/exists/);
    expect(presetNameError('Studio', existing, 'Rainy alley')).toMatch(/exists/);
  });
  it('renames a key and keeps the others', () => {
    const rigs = { night: 1, 'Rainy alley': 2 };
    expect(renameKey(rigs, 'Rainy alley', 'Wet alley')).toEqual({ night: 1, 'Wet alley': 2 });
    expect(renameKey(rigs, 'missing', 'x')).toBe(rigs);
  });
  it('knows the built-ins', () => {
    expect(isBuiltin('night')).toBe(true);
    expect(isBuiltin('Rainy alley')).toBe(false);
  });
});
