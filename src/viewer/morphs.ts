// Morph targets (Blender shape keys, blend shapes): find them, group them per object, and
// read / write their weights as plain data for notes.

import * as THREE from 'three';

export interface MorphGroup {
  /** Stable identity within the asset (the object name, made unique). Used in note view state. */
  id: string;
  /** The meshes that share these targets: one, or every primitive of a multi-material glTF mesh. */
  meshes: THREE.Mesh[];
  /** Target names, by influence index. */
  targets: string[];
  /** Weights as loaded (glTF `weights`), restored by "Reset all". */
  defaults: number[];
}

/** Morph weights by group id, then target name. Only weights that differ from the defaults. */
export type MorphState = Record<string, Record<string, number>>;

function targetNames(mesh: THREE.Mesh): string[] {
  const dict = mesh.morphTargetDictionary ?? {};
  const names = new Array<string>(mesh.morphTargetInfluences?.length ?? 0);
  for (let i = 0; i < names.length; i++) names[i] = String(i);
  for (const [name, i] of Object.entries(dict)) names[i] = name;
  return names;
}

const signature = (m: THREE.Mesh) => targetNames(m).join('\u0000');

/**
 * Every object with morph targets under `root`. A glTF mesh with several primitives loads as a
 * group of sibling meshes with identical targets; those become one group named after the parent.
 */
export function collectMorphs(root: THREE.Object3D): MorphGroup[] {
  const withMorphs: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.morphTargetInfluences?.length) withMorphs.push(m);
  });

  const owners = new Map<THREE.Object3D, THREE.Mesh[]>();
  for (const mesh of withMorphs) {
    const parent = mesh.parent;
    const siblings = parent && !(parent as THREE.Mesh).isMesh && parent !== root
      ? parent.children.filter((c): c is THREE.Mesh => (c as THREE.Mesh).isMesh)
      : [];
    const sig = signature(mesh);
    const shared = siblings.length > 1 && siblings.every((s) => s.morphTargetInfluences?.length && signature(s) === sig);
    const owner = shared ? parent! : mesh;
    owners.set(owner, [...(owners.get(owner) ?? []), mesh]);
  }

  const used = new Set<string>();
  const groups: MorphGroup[] = [];
  for (const [owner, meshes] of owners) {
    const base = owner.name || meshes[0].name || 'mesh';
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base} (${n})`;
    used.add(id);
    groups.push({ id, meshes, targets: targetNames(meshes[0]), defaults: [...meshes[0].morphTargetInfluences!] });
  }
  return groups;
}

export function getMorph(g: MorphGroup, index: number): number {
  return g.meshes[0].morphTargetInfluences?.[index] ?? 0;
}

export function setMorph(g: MorphGroup, index: number, value: number) {
  for (const m of g.meshes) if (m.morphTargetInfluences && index < m.morphTargetInfluences.length) m.morphTargetInfluences[index] = value;
}

export function resetMorphs(groups: MorphGroup[]) {
  for (const g of groups) g.defaults.forEach((v, i) => setMorph(g, i, v));
}

const round = (n: number) => Math.round(n * 1e4) / 1e4;

export function morphState(groups: MorphGroup[]): MorphState {
  const out: MorphState = {};
  for (const g of groups) {
    g.targets.forEach((name, i) => {
      const v = getMorph(g, i);
      if (Math.abs(v - g.defaults[i]) > 1e-4) (out[g.id] ??= {})[name] = round(v);
    });
  }
  return out;
}

/** Restore weights from a note: everything back to its default, then the stored values. */
export function applyMorphState(groups: MorphGroup[], state: MorphState | undefined) {
  resetMorphs(groups);
  if (!state) return;
  for (const g of groups) {
    const values = state[g.id];
    if (!values) continue;
    for (const [name, v] of Object.entries(values)) {
      const i = g.targets.indexOf(name);
      if (i >= 0 && typeof v === 'number') setMorph(g, i, v);
    }
  }
}

/**
 * Which groups each clip animates (tracks on `<mesh>.morphTargetInfluences`), by clip name.
 * While such a clip is active the mixer writes those weights every frame.
 */
export function morphGroupsByClip(groups: MorphGroup[], clips: THREE.AnimationClip[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const clip of clips) {
    const ids = new Set<string>();
    for (const track of clip.tracks) {
      const parsed = THREE.PropertyBinding.parseTrackName(track.name);
      if (parsed.propertyName !== 'morphTargetInfluences') continue;
      for (const g of groups)
        if (g.meshes.some((m) => m.name === parsed.nodeName || m.uuid === parsed.nodeName)) ids.add(g.id);
    }
    if (ids.size) out.set(clip.name || 'clip', ids);
  }
  return out;
}
