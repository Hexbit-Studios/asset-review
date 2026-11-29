import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import * as THREE from 'three';
import { NodeIO } from '@gltf-transform/core';
import { KHRTextureBasisu } from '@gltf-transform/extensions';
import { describeTextureFormat, gpuFormatName, ktx2SourceFormat } from '../src/viewer/textureFormats.ts';

describe('texture formats', () => {
  it('reads the Basis format of the KTX2 example textures', async () => {
    const doc = await new NodeIO()
      .registerExtensions([KHRTextureBasisu])
      .read(fileURLToPath(new URL('../examples/models/crate_ktx2.glb', import.meta.url)));
    expect(doc.getRoot().listExtensionsRequired().map((e) => e.extensionName)).toContain('KHR_texture_basisu');
    const textures = doc.getRoot().listTextures();
    expect(textures.map((t) => [t.getName(), t.getMimeType(), ktx2SourceFormat(t.getImage()!)])).toEqual([
      ['crate_basecolor', 'image/ktx2', 'ETC1S'],
      ['crate_normal', 'image/ktx2', 'UASTC (Zstd)'],
    ]);
  });

  it('is null for anything that is not KTX2', () => {
    const png = fs.readFileSync(new URL('../examples/sprites/runner.png', import.meta.url));
    expect(ktx2SourceFormat(new Uint8Array(png))).toBeNull();
    expect(ktx2SourceFormat(new Uint8Array(4))).toBeNull();
  });

  it('describes compressed textures for the Info box', () => {
    const t = new THREE.CompressedTexture([], 256, 256, THREE.RGBA_BPTC_Format);
    t.userData.ktx2Source = 'ETC1S';
    expect(describeTextureFormat(t)).toBe('KTX2 ETC1S → BC7');
    expect(describeTextureFormat(new THREE.CompressedTexture([], 4, 4, THREE.RGBA_S3TC_DXT5_Format))).toBe('BC3');
    expect(describeTextureFormat(new THREE.Texture())).toBeNull();
    expect(gpuFormatName(THREE.RGBA_ASTC_4x4_Format)).toBe('ASTC 4×4');
  });
});
