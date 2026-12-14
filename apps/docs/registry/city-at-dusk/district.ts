import model from './district.gltf.json';
export const columns = 72,
  rows = 84,
  count = columns * rows;
export const initial = {
  distance: 0,
  time: 0,
  skyOnly: 0,
  offset: 0,
  speed: 9,
  yaw: -0.055,
  pitch: -0.155,
  height: 104,
  culling: true,
  inspect: false,
};
export const viewpoints = {
  Skyline: initial,
  Sky: { ...initial, skyOnly: 1, pitch: 0.34, yaw: 0.025 },
  Avenue: { ...initial, height: 5, yaw: 0, pitch: 0.045, distance: 31, offset: -7.1 },
  Facade: { ...initial, height: 18, yaw: 1.38, pitch: 0.04, distance: 28, offset: 20 },
};
export type Flight = typeof initial;
export const sun = [0.102, 0.157, -1] as const;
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
  const eye: [number, number, number] = [s.offset, height, 120 - distance];
  const aspect = size[0] / size[1],
    verticalFov = aspect < 1 ? 1.23 : 0.93;
  return {
    air: { forward, up, aspect, verticalFov },
    eye,
    view: {
      eye,
      forward,
      right,
      up,
      size,
      focal: size[1] / (2 * Math.tan(verticalFov / 2)),
      travel: speed / 120,
      time: s.time,
      skyOnly: s.skyOnly,
      shutter: speed > 0 ? 1 / 120 : 0,
    },
  };
}

/** Each piece has one position accessor and one index stream per finish.
 * Split vertices only at material and flat-normal discontinuities. */
function decodeKit() {
  const bytes = Uint8Array.from(atob(model.buffers[0]!.uri.split(',')[1]!), (c) => c.charCodeAt(0));
  const vertices: number[] = [],
    indices: number[] = [],
    heights: number[] = [],
    commands: number[] = [];
  for (const [piece, mesh] of model.meshes.entries()) {
    const first = indices.length;
    const a = model.accessors[mesh.primitives[0]!.attributes.POSITION]!;
    const xyz = new Float32Array(bytes.buffer, model.bufferViews[a.bufferView]!.byteOffset, a.count * 3);
    const unique = new Map<string, number>();
    heights.push(a.max![1]!);
    for (const part of mesh.primitives) {
      const accessor = model.accessors[part.indices]!;
      const list = new Uint16Array(
        bytes.buffer,
        model.bufferViews[accessor.bufferView]!.byteOffset,
        accessor.count
      );
      for (let i = 0; i < list.length; i += 3) {
        const p = list[i]! * 3,
          q = list[i + 1]! * 3,
          r = list[i + 2]! * 3;
        const normal = [0, 1, 2].map((axis) => {
          const j = (axis + 1) % 3,
            k = (axis + 2) % 3;
          return (
            (xyz[q + j]! - xyz[p + j]!) * (xyz[r + k]! - xyz[p + k]!) -
            (xyz[q + k]! - xyz[p + k]!) * (xyz[r + j]! - xyz[p + j]!)
          );
        });
        const length = Math.hypot(...normal);
        if (!length) throw new Error(`Degenerate face: ${mesh.name}`);
        const n = normal.map((c) => c / length);
        for (const v of [p, q, r]) {
          const key = `${v}/${n.map((x) => Math.round(x * 10000))}/${part.material}`;
          let index = unique.get(key);
          if (index === undefined) {
            index = vertices.length / 8;
            vertices.push(xyz[v]!, xyz[v + 1]!, xyz[v + 2]!, piece, ...n, part.material);
            unique.set(key, index);
          }
          indices.push(index);
        }
      }
    }
    commands.push(indices.length - first, 0, first, 0, 0);
  }
  return {
    vertices: Float32Array.from(vertices),
    indices: Uint32Array.from(indices),
    commands: Uint32Array.from(commands),
    heights,
  };
}

export function district() {
  const kit = decodeKit();
  let seed = 482;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const values: number[] = [];
  // origin + mesh; scale + deterministic material key; yaw basis, road speed, height.
  function add(
    id: number,
    x: number,
    y: number,
    z: number,
    w = 1,
    h = 1,
    d = 1,
    yaw = 0,
    speed = 0,
    paint = random()
  ) {
    values.push(x, y, z, id, w, h, d, paint, Math.cos(yaw), Math.sin(yaw), speed, kit.heights[id]! * h);
  }
  for (let i = 0; i < count; i++) {
    const col = (i % columns) - 35.5,
      row = Math.floor(i / columns);
    const x = col * 43 + Math.sign(col) * 27,
      z = 600 - row * 46;
    const cluster = 0.55 + 0.45 * Math.cos(x * 0.013 + z * 0.008) ** 2;
    let h = (24 + random() ** 2.4 * 162) * cluster;
    if (Math.abs(x) < 80) h *= 0.68;
    if (Math.abs(x) < 100 && z < -800) h *= 0.45;
    const choice = random();
    const family = h < 49 ? [1, 4, 6, 7, 10] : h < 93 ? [0, 2, 4, 6, 8, 10] : [0, 3, 5, 8, 9, 11];
    let style = family[Math.floor(choice * family.length)]!;
    if (col === -1.5 && row === 14) {
      h = 191;
      style = 5;
    }
    if (col === 2.5 && row === 17) {
      h = 234;
      style = 11;
    }
    const width = 24 + random() * 13,
      depth = 25 + random() * 12,
      paint = random();
    // One pocket park every eight blocks, including a gap beside the first junction.
    if (col === 0.5 && row % 16 === 13) add(54, x, 0, z, 1, 1, 1, 0, 0, paint);
    else add(style, x, 0, z, width / 32, Math.max(0.58, h / kit.heights[style]!), depth / 32, 0, 0, paint);
  }
  const pi = Math.PI;
  // Each 92 m boulevard section ends eight metres short of the crossing.
  for (let row = 0; row < 40; row++) {
    const z = 531 - row * 92;
    add(53, 0, 0, z);
    for (const sign of [-1, 1]) {
      const yaw = sign < 0 ? pi : 0;
      add(52, sign * 23, 0, z, 1, 1, 1, yaw);
      add(47, sign * 17, 0.21, z + sign * 36, 1, 1, 1, yaw);
      for (const dz of [-30, -10, 10, 30]) {
        add(40, sign * 16.8, 0.21, z + dz, 1, 1, 1, yaw + pi);
        const scale = 0.86 + random() * 0.41;
        add(42 + Math.floor(random() * 3), sign * 20, 0.21, z + dz + 4, scale, scale, scale);
      }
      for (let j = -3; j <= 3; j++)
        if (random() > 0.27) add(36 + Math.floor(random() * 3), sign * 14.4, 0, z + j * 8, 1, 1, 1, yaw);
      add(45, sign * 19, 0.21, z + sign * 2, 1, 1, 1, yaw + pi * 0.5);
      add(46, sign * 25, 0.21, z + sign * 23, 1, 1, 1, yaw + pi * 0.5);
      add(48, sign * 24, 0.21, z - sign * 8, 1, 1, 1, yaw + pi * 0.5);
      add(50, sign * 25, 0.21, z - sign * 14, 0.63, 1, 0.67);
    }
    for (const dz of [-22, 0, 22]) add(41, 0, 0.4, z + dz);
    for (const dz of [-31, -14, 13, 31]) add(43, 0, 0.4, z + dz, 0.72, 0.74, 0.72);
    if (row % 8 === 6) {
      const parkZ = z + 23;
      add(49, 48, 0.26, parkZ);
      for (const dx of [-11, 11]) for (const dz of [-12, -5, 5, 12]) add(42, 48 + dx, 0.26, parkZ + dz);
    }
  }
  // Staggered lanes. Negative z is north; opposing lanes show headlights.
  for (const sign of [-1, 1])
    for (let lane = 0; lane < 3; lane++) {
      const speed = 17 - 3 * lane;
      for (let j = 0; j < 112; j++) {
        const kind = lane === 2 && j % 8 === 0 ? 39 : 36 + Math.floor(random() * 3);
        add(
          kind,
          sign * (4.65 + lane * 3.32),
          0.01,
          560 - j * 32 + random() * 18,
          1,
          1,
          1,
          sign < 0 ? pi : 0,
          -speed * sign
        );
      }
    }
  add(51, 0, 0, -110);
  add(51, 0, 0, -800);
  add(55, 0, 0, -1200, 3500, 1, 4300);
  return { ...kit, lots: new Float32Array(values), instances: values.length / 12 };
}
