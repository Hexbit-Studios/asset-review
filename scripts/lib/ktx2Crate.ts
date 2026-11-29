// A crate with KTX2 (Basis Universal) textures, for the KHR_texture_basisu loader path:
// base colour in ETC1S (small, sRGB) and a normal map in UASTC (higher quality, linear).
import { Document, NodeIO } from '@gltf-transform/core';
import { KHRTextureBasisu } from '@gltf-transform/extensions';
import { encodeToKTX2 } from 'ktx2-encoder';
import { Pixels, hex } from './png.ts';

const S = 256;

function baseColor(): Pixels {
  const p = new Pixels(S, S);
  // Planks with a dark frame and a cross brace.
  p.rect(0, 0, S, S, hex('#6b4a2b'));
  for (let i = 0; i < 4; i++) p.rect(24, 24 + i * 52, S - 48, 48, hex(i % 2 ? '#9a6a3c' : '#a8743f'));
  for (let t = 0; t < S - 48; t++) {
    const x = 24 + t;
    for (let w = -10; w <= 10; w++) {
      p.set(x, Math.min(S - 25, Math.max(24, 24 + t + w)), hex('#7a5530'));
    }
  }
  // Wood grain, so ETC1S artefacts are visible when zoomed in.
  for (let y = 24; y < S - 24; y += 3) for (let x = 24; x < S - 24; x += 7 + ((x * 13 + y * 7) % 5)) p.set(x, y, hex('#5e4026'));
  // Corner plates.
  for (const [x, y] of [[0, 0], [S - 32, 0], [0, S - 32], [S - 32, S - 32]]) p.rect(x, y, 32, 32, hex('#b0b8c8'));
  return p;
}

/** Tangent-space normals: grooves between the planks and a raised frame. */
function normalMap(): Pixels {
  const p = new Pixels(S, S);
  const flat: [number, number, number, number] = [128, 128, 255, 255];
  p.rect(0, 0, S, S, flat);
  const groove = (y: number) => {
    p.rect(24, y - 2, S - 48, 2, [128, 70, 230, 255]);
    p.rect(24, y, S - 48, 2, [128, 186, 230, 255]);
  };
  for (let i = 1; i < 4; i++) groove(24 + i * 52 - 2);
  // Frame bevel.
  p.rect(20, 20, S - 40, 4, [128, 186, 230, 255]);
  p.rect(20, S - 24, S - 40, 4, [128, 70, 230, 255]);
  p.rect(20, 20, 4, S - 40, [70, 128, 230, 255]);
  p.rect(S - 24, 20, 4, S - 40, [186, 128, 230, 255]);
  return p;
}

async function ktx2(p: Pixels, opts: { uastc: boolean; srgb: boolean }) {
  // The Basis encoder logs every mip level; keep `pnpm fixtures` readable.
  const log = console.log;
  console.log = () => {};
  try {
    return await encode(p, opts);
  } finally {
    console.log = log;
  }
}

function encode(p: Pixels, opts: { uastc: boolean; srgb: boolean }) {
  return encodeToKTX2(p.png(), {
    isUASTC: opts.uastc,
    isSetKTX2SRGBTransferFunc: opts.srgb,
    isPerceptual: opts.srgb,
    isNormalMap: !opts.srgb,
    generateMipmap: true,
    qualityLevel: 128,
    // We already have the pixels; skip decoding the PNG we just encoded.
    imageDecoder: async () => ({ data: p.data, width: p.width, height: p.height }),
  });
}

/** Unit cube, one quad per face, with UVs covering the whole texture. */
function cube() {
  const faces: [number[], number[], number[]][] = [
    // normal, u axis, v axis
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], tan: number[] = [], idx: number[] = [];
  faces.forEach(([n, u, v], f) => {
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      // Sits on the ground: y from 0 to 1.
      pos.push(...[0, 1, 2].map((k) => 0.5 * (n[k] + su * u[k] + sv * v[k]) + (k === 1 ? 0.5 : 0)));
      nrm.push(...n);
      tan.push(...u, 1);
      uv.push((su + 1) / 2, 1 - (sv + 1) / 2);
    }
    idx.push(f * 4, f * 4 + 1, f * 4 + 2, f * 4, f * 4 + 2, f * 4 + 3);
  });
  return { pos, nrm, uv, tan, idx };
}

export async function ktx2CrateGlb(): Promise<Uint8Array> {
  const doc = new Document();
  doc.createExtension(KHRTextureBasisu).setRequired(true);
  const buffer = doc.createBuffer();
  const g = cube();
  const acc = (type: 'VEC2' | 'VEC3' | 'VEC4' | 'SCALAR', a: number[], Arr: typeof Float32Array | typeof Uint16Array = Float32Array) =>
    doc.createAccessor().setType(type).setArray(new Arr(a)).setBuffer(buffer);
  const tex = async (name: string, p: Pixels, opts: { uastc: boolean; srgb: boolean }) =>
    doc.createTexture(name).setMimeType('image/ktx2').setImage(await ktx2(p, opts)).setURI(`${name}.ktx2`);
  const material = doc
    .createMaterial('crate')
    .setBaseColorTexture(await tex('crate_basecolor', baseColor(), { uastc: false, srgb: true }))
    .setNormalTexture(await tex('crate_normal', normalMap(), { uastc: true, srgb: false }))
    .setRoughnessFactor(0.8)
    .setMetallicFactor(0);
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', acc('VEC3', g.pos))
    .setAttribute('NORMAL', acc('VEC3', g.nrm))
    .setAttribute('TANGENT', acc('VEC4', g.tan))
    .setAttribute('TEXCOORD_0', acc('VEC2', g.uv))
    .setIndices(acc('SCALAR', g.idx, Uint16Array))
    .setMaterial(material);
  const mesh = doc.createMesh('crate').addPrimitive(prim);
  doc.createScene('crate').addChild(doc.createNode('crate').setMesh(mesh));
  return new NodeIO().registerExtensions([KHRTextureBasisu]).writeBinary(doc);
}
