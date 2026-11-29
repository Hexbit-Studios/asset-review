import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { applyMorphState, collectMorphs, getMorph, morphGroupsByClip, morphState, resetMorphs, setMorph } from '../src/viewer/morphs.ts';

function morphMesh(name: string, targets: string[], weights: number[] = []) {
  const g = new THREE.BoxGeometry();
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  g.morphAttributes.position = targets.map((t) => {
    const a = pos.clone();
    a.name = t;
    return a;
  });
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
  m.name = name;
  m.updateMorphTargets();
  weights.forEach((w, i) => (m.morphTargetInfluences![i] = w));
  return m;
}

describe('morph targets', () => {
  it('groups the primitives of one glTF mesh and keeps other meshes apart', () => {
    const root = new THREE.Group();
    const face = new THREE.Group();
    face.name = 'Face';
    face.add(morphMesh('Face_skin', ['smile', 'blink']), morphMesh('Face_eyes', ['smile', 'blink']));
    root.add(face, morphMesh('Body', ['breathe']), new THREE.Mesh(new THREE.BoxGeometry()));
    const groups = collectMorphs(root);
    expect(groups.map((g) => [g.id, g.meshes.length, g.targets])).toEqual([
      ['Face', 2, ['smile', 'blink']],
      ['Body', 1, ['breathe']],
    ]);
    setMorph(groups[0], 1, 0.5);
    expect(groups[0].meshes.map((m) => m.morphTargetInfluences![1])).toEqual([0.5, 0.5]);
  });

  it('makes ids unique when objects share a name', () => {
    const root = new THREE.Group();
    root.add(morphMesh('Cube', ['a']), morphMesh('Cube', ['b']));
    expect(collectMorphs(root).map((g) => g.id)).toEqual(['Cube', 'Cube (2)']);
  });

  it('stores only changed weights and restores them over the defaults', () => {
    const root = new THREE.Group();
    root.add(morphMesh('Slime', ['squash', 'stretch'], [0.2, 0]));
    const groups = collectMorphs(root);
    expect(morphState(groups)).toEqual({});
    setMorph(groups[0], 1, 0.75);
    const state = morphState(groups);
    expect(state).toEqual({ Slime: { stretch: 0.75 } });

    setMorph(groups[0], 0, 1);
    applyMorphState(groups, state);
    expect([getMorph(groups[0], 0), getMorph(groups[0], 1)]).toEqual([0.2, 0.75]);
    // Unknown objects / targets from an older version of the asset are ignored.
    applyMorphState(groups, { Slime: { gone: 1 }, Other: { x: 1 } });
    resetMorphs(groups);
    expect(getMorph(groups[0], 1)).toBe(0);
  });

  it('finds the clips that animate a group', () => {
    const root = new THREE.Group();
    root.add(morphMesh('Slime', ['squash']));
    const groups = collectMorphs(root);
    const bounce = new THREE.AnimationClip('bounce', 1, [new THREE.NumberKeyframeTrack('Slime.morphTargetInfluences', [0, 1], [0, 1])]);
    const spin = new THREE.AnimationClip('spin', 1, [new THREE.QuaternionKeyframeTrack('Slime.quaternion', [0], [0, 0, 0, 1])]);
    const byClip = morphGroupsByClip(groups, [bounce, spin]);
    expect([...byClip.keys()]).toEqual(['bounce']);
    expect([...byClip.get('bounce')!]).toEqual(['Slime']);
  });
});
