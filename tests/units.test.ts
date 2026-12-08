import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { projectUnitScale } from '../src/viewer/loadModel.ts';
import { ModelContent } from '../src/viewer/content.ts';

describe('unitsPerMetre', () => {
  it('scales models to metres, except voxels and unset or nonsense values', () => {
    expect(projectUnitScale('glb', 32)).toBe(1 / 32);
    expect(projectUnitScale('fbx', 100)).toBe(0.01);
    expect(projectUnitScale('vox', 32)).toBeNull();
    for (const u of [undefined, 0, -4, 1, NaN, Infinity]) expect(projectUnitScale('glb', u)).toBeNull();
  });

  it('gives the size in metres and in the project units', () => {
    // A 120-unit-tall box in a 32-units-per-metre project, wrapped as loadModel wraps it.
    const box = new THREE.Mesh(new THREE.BoxGeometry(64, 120, 32), new THREE.MeshBasicMaterial());
    const wrapper = new THREE.Group();
    wrapper.scale.setScalar(1 / 32);
    wrapper.add(box);
    const stats = new ModelContent(wrapper, [], 32).stats();
    expect(stats.find((s) => s.label === 'Size (m)')?.value).toBe('2.00 × 3.75 × 1.00');
    expect(stats.find((s) => s.label === 'Size (units, 32/m)')?.value).toBe('64 × 120 × 32');
    expect(new ModelContent(box.clone(), []).stats().some((s) => s.label.startsWith('Size (units'))).toBe(false);
  });
});
