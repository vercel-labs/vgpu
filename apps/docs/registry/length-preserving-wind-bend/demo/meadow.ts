import { geometry, type Gpu } from 'vgpu';
import library from './plants.json';

const height = (x: number, z: number) =>
  0.28 * Math.sin(x * 0.8 + z * 0.39) + 0.12 * Math.cos(1.3 * z - 0.32 * x) - 0.03 * z;
const path = (z: number) => 0.78 + 0.91 * Math.sin(z * 0.94 - 0.5);
const bytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export function meadow(gpu: Gpu) {
  let seed = 712;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const batches: Record<keyof typeof library, number[]> = {
    tree: [],
    grass: [],
    poppy: [],
    oat: [],
    shrub: [],
  };
  function plant(kind: keyof typeof library, x: number, z: number, size: number, flex: number) {
    const angle = random() * Math.PI * 2;
    batches[kind].push(
      x,
      height(x, z) - 0.018,
      z,
      size,
      Math.cos(angle),
      Math.sin(angle),
      flex,
      random()
    );
  }
  plant('tree', -2.28, -1.9, 0.89, 0.35);
  for (let i = 0; i < 10; i++)
    plant('tree', random() * 21 - 10, -8 - random() * 3, 0.24 + random() * 0.25, 0.25);
  for (const [x, z] of [
    [-2.3, 0],
    [-2, -2],
    [2.6, -0.6],
    [3.4, -1.3],
    [-1.4, 2.1],
    [3.1, 1.1],
    [-3.8, -3],
    [1.7, -4],
  ] as const)
    plant('shrub', x, z, 0.75 + random() * 0.5, 0.68);
  for (let i = 0; i < 4900; i++) {
    const z = 3.82 - 11.7 * random() ** 1.5;
    const x = (random() * 2 - 1) * (5.5 - z) * 0.85;
    if (Math.abs(x - path(z)) < 0.36 + random() * 0.26) continue;
    const patch = Math.sin(2.8 * x + z) * Math.cos(z * 2.4 - x);
    plant('grass', x, z, 0.54 + random() * 0.55 + 0.27 * patch, 1.35);
    if (i % 7 === 0 && patch > 0 && z < 3.2) plant('oat', x, z, 0.51 + 0.53 * random(), 1.15);
    if (i % 6 === 0 && patch < -0.25 && z < 3.48)
      plant('poppy', x, z, 0.44 + 0.49 * random(), 0.95);
  }
  // Per-instance root/scale and yaw/flexibility/phase. Terrain uses the same layout, with zero flex.
  const make = (
    vertices: Uint8Array<ArrayBuffer>,
    indices: Uint16Array<ArrayBuffer>,
    instances: number[]
  ) =>
    geometry(gpu, {
      buffers: [
        { data: vertices, stride: 16, attributes: { point: 'float32x3', tint: 'unorm8x4' } },
        {
          data: new Float32Array(instances),
          stepMode: 'instance',
          attributes: { root: 'float32x4', variation: 'float32x4' },
        },
      ],
      indices,
    });
  const plants = Object.entries(library).map(([kind, [v, i]]) =>
    make(bytes(v!), new Uint16Array(bytes(i!).buffer), batches[kind as keyof typeof library])
  );
  const grid = 128;
  const terrain = new Float32Array((grid + 1) ** 2 * 4);
  const triangles = [];
  for (let j = 0; j <= grid; j++)
    for (let i = 0; i <= grid; i++) {
      const n = j * (grid + 1) + i;
      const x = (i / grid - 0.5) * 24,
        z = 4.6 - (j / grid) * 16;
      terrain.set([x, height(x, z), z], n * 4);
      if (j < grid && i < grid)
        triangles.push(n, n + 1, n + grid + 1, n + 1, n + grid + 2, n + grid + 1);
    }
  return [
    make(new Uint8Array(terrain.buffer), new Uint16Array(triangles), [0, 0, 0, 1, 1, 0, 0, 0]),
    ...plants,
  ];
}
