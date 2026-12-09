import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Document, NodeIO } from '@gltf-transform/core';
import { ModelContent } from '../src/viewer/content.ts';
import { meshLabels } from '../src/viewer/texelDensity.ts';

/**
 * A glb laid out the way a character creator writes one: one unnamed mesh with a primitive per part, every
 * primitive drawing from the same vertex buffer (one POSITION accessor, one UV accessor) with its own indices.
 */
async function sharedBufferGlb(): Promise<ArrayBuffer> {
  const doc = new Document();
  const buffer = doc.createBuffer();
  // two quads side by side: 8 vertices
  const position = doc.createAccessor().setType('VEC3').setBuffer(buffer).setArray(new Float32Array([
    0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
    2, 0, 0, 3, 0, 0, 3, 1, 0, 2, 1, 0,
  ]));
  const uv = doc.createAccessor().setType('VEC2').setBuffer(buffer).setArray(new Float32Array([
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
  ]));
  const mesh = doc.createMesh(); // no name, as the creator writes it
  for (const [part, first] of [['tunic', 0], ['sword', 4]] as const) {
    const indices = doc.createAccessor().setType('SCALAR').setBuffer(buffer)
      .setArray(new Uint16Array([first, first + 1, first + 2, first, first + 2, first + 3]));
    mesh.addPrimitive(doc.createPrimitive().setAttribute('POSITION', position).setAttribute('TEXCOORD_0', uv)
      .setIndices(indices).setMaterial(doc.createMaterial(part)));
  }
  doc.createScene().addChild(doc.createNode('Character').setMesh(mesh));
  const glb = await new NodeIO().writeBinary(doc);
  return glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer;
}

async function load(glb: ArrayBuffer): Promise<THREE.Object3D> {
  return new Promise((resolve, reject) => new GLTFLoader().parse(glb, '', (gltf) => resolve(gltf.scene), reject));
}

const stat = (content: ModelContent, label: string) => content.stats().find((s) => s.label === label)?.value;

describe('model stats', () => {
  it("counts a vertex buffer the primitives share once, as the file stores it", async () => {
    const content = new ModelContent(await load(await sharedBufferGlb()), []);
    expect(stat(content, 'Meshes')).toBe('2');
    expect(stat(content, 'Vertices')).toBe('8');
    expect(stat(content, 'Triangles')).toBe('4');
  });

  it('still counts meshes with buffers of their own, each', () => {
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BoxGeometry()), new THREE.Mesh(new THREE.BoxGeometry()));
    expect(stat(new ModelContent(root, []), 'Vertices')).toBe('48');
  });

  it('names the primitives of an unnamed mesh after their materials', async () => {
    const meshes: THREE.Mesh[] = [];
    (await load(await sharedBufferGlb())).traverse((o) => ((o as THREE.Mesh).isMesh ? meshes.push(o as THREE.Mesh) : null));
    expect(meshes.map((m) => m.name)).toEqual(['mesh_0', 'mesh_0_1']); // what three.js makes up
    expect(meshLabels(meshes)).toEqual(['tunic', 'sword']);
  });

  it("keeps a mesh's own name, and numbers names that repeat", () => {
    const named = (name: string, material = '') => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ name: material }));
      m.name = name;
      return m;
    };
    expect(meshLabels([named('Crate', 'wood'), named('mesh_3'), named('mesh_0', 'cloth'), named('mesh_0_1', 'cloth')]))
      .toEqual(['Crate', 'mesh_3', 'cloth', 'cloth (2)']);
  });
});
