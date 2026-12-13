import { composeMatrix, multiplyMatrices } from 'vgpu/scene';
import { dualQuaternionFromMatrix } from '../dual-quaternion-skinning/dual-quaternion-skinning';
import asset from './turn.gltf.json';

// This one clip has constant joint translations, unit scales, and 33 equally
// spaced rotations. Read only its tightly packed accessors, not arbitrary glTF.
const bytes = Uint8Array.from(atob(asset.buffers[0].uri.split(',')[1]), (x) => x.charCodeAt(0));
function read(i: number) {
  const a = asset.accessors[i],
    v = asset.bufferViews[a.bufferView];
  const Type = a.componentType === 5126 ? Float32Array : a.componentType === 5123 ? Uint16Array : Uint8Array;
  return new Type(bytes.buffer, v.byteOffset, v.byteLength / Type.BYTES_PER_ELEMENT);
}
const skin = asset.skins[0],
  clip = asset.animations[0],
  bind = read(skin.inverseBindMatrices);
const tracks = skin.joints.map((node, index) => {
  const parent = skin.joints.findIndex((i) => asset.nodes[i].children?.includes(node));
  const channel = clip.channels.find((c) => c.target.node === node && c.target.path === 'rotation')!;
  const q = read(clip.samplers[channel.sampler].output);
  if (q.length !== 132 || parent >= index) throw Error('Unexpected Turn rig');
  return { q, position: asset.nodes[node].translation, parent };
});
export function pose(seconds: number) {
  const frame = (((seconds % 4) + 4) % 4) * 8,
    i = Math.min(31, Math.floor(frame)),
    t = frame - i;
  const worlds: Float32Array[] = [];
  const pairs = new Float32Array(8 * tracks.length);
  tracks.forEach(({ q, position, parent }, j) => {
    const a = q.subarray(4 * i, 4 * i + 4),
      b = q.subarray(4 * i + 4, 4 * i + 8);
    const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    const theta = Math.acos(Math.min(1, Math.abs(dot)));
    const weight = (s: number) => (theta < 1e-5 ? s : Math.sin(theta * s) / Math.sin(theta));
    const quaternion = Array.from(a, (x, k) => x * weight(1 - t) + (dot < 0 ? -1 : 1) * b[k] * weight(t));
    const local = composeMatrix({ position, quaternion }, new Float32Array(16));
    const world = parent < 0 ? local : multiplyMatrices(worlds[parent], local, new Float32Array(16));
    worlds.push(world);
    pairs.set(
      dualQuaternionFromMatrix(
        multiplyMatrices(world, bind.subarray(j * 16, j * 16 + 16), new Float32Array(16)),
      ),
      j * 8,
    );
  });
  return pairs;
}
export function geometry() {
  const mesh = asset.meshes[0].primitives[0],
    a = mesh.attributes;
  const p = read(a.POSITION),
    n = read(a.NORMAL),
    uv = read(a.TEXCOORD_0),
    j = read(a.JOINTS_0),
    w = read(a.WEIGHTS_0);
  const vertices = new Float32Array((p.length / 3) * 16);
  for (let i = 0; i < p.length / 3; i++) {
    vertices.set(p.subarray(i * 3, i * 3 + 3), i * 16);
    vertices[i * 16 + 3] = uv[i * 2] * 4;
    vertices.set(n.subarray(i * 3, i * 3 + 3), i * 16 + 4);
    vertices.set(j.subarray(i * 4, i * 4 + 4), i * 16 + 8);
    vertices.set(w.subarray(i * 4, i * 4 + 4), i * 16 + 12);
  }
  return { vertices, indices: Uint32Array.from(read(mesh.indices)) };
}
