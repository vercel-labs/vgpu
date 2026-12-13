import model from './district.gltf.json';
export const columns = 72,
  rows = 84,
  count = columns * rows + 3;
export const initial = {
  distance: 0,
  speed: 9,
  yaw: -0.055,
  pitch: -0.155,
  height: 104,
  culling: true,
  inspect: false,
};
export type Flight = typeof initial;
export const sun = [0.145, 0.115, -1] as const;
export function cameraFor(size: readonly [number, number], s: Flight) {
  const { yaw, pitch, height, distance, speed } = s;
  const forward: [number, number, number] = [
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.cos(yaw) * Math.cos(pitch),
  ];
  const up: [number, number, number] = [
    -Math.sin(yaw) * Math.sin(pitch),
    Math.cos(pitch),
    Math.cos(yaw) * Math.sin(pitch),
  ];
  const right: [number, number, number] = [Math.cos(yaw), 0, Math.sin(yaw)];
  const eye: [number, number, number] = [0, height, 120 - distance];
  const aspect = size[0] / size[1],
    verticalFov = aspect < 1 ? 1.23 : 0.93;
  return {
    air: { forward, up, aspect, verticalFov },
    eye,
    view: { eye, forward, right, up, size, focal: size[1] / (2 * Math.tan(verticalFov / 2)), travel: speed / 120 },
  };
}

/** The export shares one index accessor across the twelve 32-vertex meshes. */
export function district() {
  const bytes = Uint8Array.from(atob(model.buffers[0]!.uri.split(',')[1]!), (c) => c.charCodeAt(0));
  // Expand the face seams so even sub-pixel triangles have stable normals.
  const source = new Uint16Array(bytes.buffer, 0, 144);
  const indices = new Uint16Array(144);
  const vertices = new Float32Array(96 * 4);
  for (let face = 0; face < 24; face++) {
    const points = [0, 1, 2, 5].map((i) => source[face * 6 + i]!);
    const pos = (k: number) => {
      const v = points[k]! % 8;
      return [[-1, 1, 1, -1][v % 4]!, v >= 4 ? 1 : -1, [1, 1, -1, -1][v % 4]!];
    };
    const edge = (k: number) => pos(k).map((v, i) => v - pos(0)[i]!);
    const a = edge(1),
      b = edge(2);
    const n = [0, 1, 2].map((i) => {
      const j = (i + 1) % 3,
        k = (i + 2) % 3;
      return (a[j]! * b[k]! - a[k]! * b[j]!) / 4;
    });
    points.forEach((id, i) => vertices.set([id, ...n], 16 * face + 4 * i));
    indices.set(
      [0, 1, 2, 0, 2, 3].map((i) => face * 4 + i),
      face * 6
    );
  }
  const kit = new Float32Array(12 * 32 * 4);
  for (const [i, mesh] of model.meshes.entries()) {
    const a = model.accessors[mesh.primitives[0]!.attributes.POSITION]!;
    const xyz = new Float32Array(bytes.buffer, model.bufferViews[a.bufferView]!.byteOffset, 3 * a.count);
    for (let k = 0; k < a.count; k++) kit.set(xyz.subarray(3 * k, 3 * k + 3), 4 * (i * 32 + k));
  }
  let seed = 482;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const lots = new Float32Array(count * 8);
  for (let i = 0; i < columns * rows; i++) {
    const col = (i % columns) - 35.5,
      row = Math.floor(i / columns);
    const x = col * 43 + Math.sign(col) * 27,
      z = 600 - row * 46;
    const cluster = 0.55 + 0.45 * Math.cos(x * 0.013 + z * 0.008) ** 2;
    let h = (24 + random() ** 2.4 * 162) * cluster;
    if (Math.abs(x) < 80) h *= 0.68;
    if (Math.abs(x) < 100 && z < -800) h *= 0.45;
    if (col === -1.5 && row === 14) h = 191;
    if (col === 2.5 && row === 17) h = 234;
    const style = Math.floor(random() * 10);
    lots.set([x, 0, z, style, 24 + random() * 13, h, 25 + random() * 14, random()], i * 8);
  }
  lots.set(
    [0, 0, -110, 10, 90, 45, 10, 0.1, 0, 0, -800, 10, 90, 44, 10, 0.2, 0, -1, -1200, 11, 3500, 1, 4300, 0.3],
    (count - 3) * 8
  );
  return { indices, kit, lots, vertices };
}
