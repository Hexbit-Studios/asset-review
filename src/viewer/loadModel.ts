import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { VOXLoader } from 'three/examples/jsm/loaders/VOXLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { fileUrl } from '../api.ts';
import { ktx2SourceFormat } from './textureFormats.ts';

export interface LoadedModel {
  object: THREE.Object3D;
  clips: THREE.AnimationClip[];
  notes: string[];
}

let draco: DRACOLoader | null = null;
let ktx2: KTX2Loader | null = null;
let ktx2Renderer: THREE.WebGLRenderer | null = null;

/**
 * KTX2 / Basis Universal textures (KHR_texture_basisu) are transcoded to a format the GPU
 * supports, so the loader needs the renderer. The viewer calls this once it has one.
 */
export function setTextureRenderer(renderer: THREE.WebGLRenderer) {
  ktx2Renderer = renderer;
  ktx2?.detectSupport(renderer);
}

/** KTX2Loader that also records what each file stored (ETC1S / UASTC) for the Info box. */
class TaggingKTX2Loader extends KTX2Loader {
  // Overrides the loader's internal entry point (every load and parse goes through it).
  async _createTexture(buffer: ArrayBuffer, config?: object): Promise<THREE.CompressedTexture> {
    // Read the header first: the buffer is transferred to the transcoder worker.
    const source = ktx2SourceFormat(new Uint8Array(buffer));
    const base = KTX2Loader.prototype as unknown as { _createTexture: (b: ArrayBuffer, c?: object) => Promise<THREE.CompressedTexture> };
    const texture = await base._createTexture.call(this, buffer, config);
    if (source) texture.userData.ktx2Source = source;
    return texture;
  }
}

function gltfLoader() {
  const loader = new GLTFLoader();
  // DRACOLoader and KTX2Loader locate their decoders via import.meta.url, which Vite bundles
  // into the build.
  draco ??= new DRACOLoader();
  loader.setDRACOLoader(draco);
  loader.setMeshoptDecoder(MeshoptDecoder);
  if (ktx2Renderer) {
    ktx2 ??= new TaggingKTX2Loader().detectSupport(ktx2Renderer);
    loader.setKTX2Loader(ktx2);
  }
  return loader;
}

/** Voxel size in metres for .vox files (MagicaVoxel has no unit). */
export const VOX_SCALE = 1 / 16;

/**
 * The scale that turns a model's units into metres, from `unitsPerMetre` in the config, or null
 * to leave it alone (no setting, a nonsense one, or a .vox, whose voxels have their own size).
 */
export function projectUnitScale(ext: string, unitsPerMetre: number | undefined): number | null {
  if (ext === 'vox' || !unitsPerMetre || !Number.isFinite(unitsPerMetre) || unitsPerMetre <= 0 || unitsPerMetre === 1) return null;
  return 1 / unitsPerMetre;
}

/**
 * Loads a model. With `unitsPerMetre` (review.config.json) it is wrapped in a group scaled to
 * metres; the wrapper keeps the model's own root free for its animations.
 */
export async function loadModel(path: string, ext: string, version: number, unitsPerMetre?: number): Promise<LoadedModel> {
  const scale = projectUnitScale(ext, unitsPerMetre);
  const m = await loadModelFile(path, ext, version, scale !== null);
  if (scale === null) return m;
  const wrapper = new THREE.Group();
  wrapper.name = 'unitsPerMetre';
  wrapper.scale.setScalar(scale);
  wrapper.add(m.object);
  m.notes.push(`Scaled ×1/${unitsPerMetre} to metres (unitsPerMetre in review.config.json)`);
  return { ...m, object: wrapper };
}

async function loadModelFile(path: string, ext: string, version: number, projectScaled: boolean): Promise<LoadedModel> {
  const url = fileUrl(path, version);
  const notes: string[] = [];
  switch (ext) {
    case 'glb':
    case 'gltf': {
      const gltf = await gltfLoader().loadAsync(url);
      return { object: gltf.scene, clips: gltf.animations, notes };
    }
    case 'blend': {
      const gltf = await gltfLoader().loadAsync(`/api/blend?path=${encodeURIComponent(path)}&v=${version}`);
      notes.push('Converted from .blend by Blender (modifiers applied)');
      return { object: gltf.scene, clips: gltf.animations, notes };
    }
    case 'fbx': {
      const obj = await new FBXLoader().loadAsync(url);
      // FBX is usually authored in centimetres (unless the project says what its units are).
      const box = new THREE.Box3().setFromObject(obj);
      const size = box.getSize(new THREE.Vector3()).length();
      if (size > 50 && !projectScaled) {
        obj.scale.multiplyScalar(0.01);
        notes.push('FBX looked like centimetres; scaled ×0.01');
      }
      return { object: obj, clips: obj.animations, notes };
    }
    case 'obj': {
      const loader = new OBJLoader();
      try {
        const mtl = await new MTLLoader().loadAsync(fileUrl(path.replace(/\.obj$/i, '.mtl'), version));
        mtl.preload();
        loader.setMaterials(mtl);
      } catch {
        notes.push('No .mtl found next to the .obj');
      }
      return { object: await loader.loadAsync(url), clips: [], notes };
    }
    case 'vox': {
      const result: any = await new VOXLoader().loadAsync(url);
      const object: THREE.Object3D = result.scene ?? new THREE.Group();
      object.scale.multiplyScalar(VOX_SCALE);
      notes.push(`Voxel size shown as ${VOX_SCALE} m`);
      return { object, clips: [], notes };
    }
    default:
      throw new Error(`Unsupported model type .${ext}`);
  }
}
