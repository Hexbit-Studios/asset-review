import * as THREE from 'three';

/**
 * What a KTX2 file stores, from its header: Basis Universal ETC1S / UASTC (transcoded on load
 * to whatever the GPU supports) or a GPU format used as is. Null if it isn't a KTX2 file.
 */
export function ktx2SourceFormat(bytes: Uint8Array): string | null {
  const id = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 80 || id.some((b, i) => bytes[i] !== b)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const vkFormat = view.getUint32(12, true);
  const supercompression = view.getUint32(44, true);
  const dfdOffset = view.getUint32(48, true);
  // The basic data format descriptor block starts after the DFD's total-size word; its colour
  // model is byte 8 of the block.
  const colorModel = dfdOffset + 12 < bytes.length ? bytes[dfdOffset + 12] : -1;
  if (supercompression === 1 || colorModel === 163) return 'ETC1S';
  if (colorModel === 166) return supercompression === 2 ? 'UASTC (Zstd)' : 'UASTC';
  if (colorModel === 167) return 'UASTC HDR';
  if (vkFormat === 0) return 'KTX2';
  return `KTX2 (vkFormat ${vkFormat})`;
}

const GPU_FORMATS: Record<number, string> = {
  [THREE.RGBA_ASTC_4x4_Format]: 'ASTC 4×4',
  [THREE.RGBA_ASTC_6x6_Format]: 'ASTC 6×6',
  [THREE.RGBA_ASTC_8x8_Format]: 'ASTC 8×8',
  [THREE.RGBA_BPTC_Format]: 'BC7',
  [THREE.RGB_BPTC_UNSIGNED_Format]: 'BC6H',
  [THREE.RGB_S3TC_DXT1_Format]: 'BC1',
  [THREE.RGBA_S3TC_DXT1_Format]: 'BC1',
  [THREE.RGBA_S3TC_DXT3_Format]: 'BC2',
  [THREE.RGBA_S3TC_DXT5_Format]: 'BC3',
  [THREE.RED_RGTC1_Format]: 'BC4',
  [THREE.RED_GREEN_RGTC2_Format]: 'BC5',
  [THREE.RGB_ETC1_Format]: 'ETC1',
  [THREE.RGB_ETC2_Format]: 'ETC2',
  [THREE.RGBA_ETC2_EAC_Format]: 'ETC2 RGBA',
  [THREE.R11_EAC_Format]: 'EAC R11',
  [THREE.RG11_EAC_Format]: 'EAC RG11',
  [THREE.RGB_PVRTC_4BPPV1_Format]: 'PVRTC 4bpp',
  [THREE.RGBA_PVRTC_4BPPV1_Format]: 'PVRTC 4bpp',
  [THREE.RGB_PVRTC_2BPPV1_Format]: 'PVRTC 2bpp',
  [THREE.RGBA_PVRTC_2BPPV1_Format]: 'PVRTC 2bpp',
  [THREE.RGBAFormat]: 'RGBA8, uncompressed',
};

/** The format a texture is uploaded to the GPU in, for compressed (KTX2, DDS…) textures. */
export function gpuFormatName(format: number): string {
  return GPU_FORMATS[format] ?? `format ${format}`;
}

/**
 * How a texture is stored, for the Info box: null for ordinary images (PNG / JPEG / WebP),
 * e.g. "KTX2 ETC1S → BC7" for a transcoded Basis texture.
 */
export function describeTextureFormat(t: THREE.Texture): string | null {
  const source = t.userData.ktx2Source as string | undefined;
  if (!(t as THREE.CompressedTexture).isCompressedTexture && !source) return null;
  const gpu = (t as THREE.CompressedTexture).isCompressedTexture ? gpuFormatName(t.format) : null;
  if (source) return `${source.startsWith('KTX2') ? source : `KTX2 ${source}`}${gpu ? ` → ${gpu}` : ''}`;
  return gpu;
}
