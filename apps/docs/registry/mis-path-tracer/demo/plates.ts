import { storage, type Gpu, type StorageBuffer } from 'vgpu';
import { misMaterialRecord } from '../materials';
import { buildSahBvh, packSahBvhTriangles } from '../../sah-bvh/sah-bvh';
type V = [number, number, number];
export function plates(gpu: Gpu, furnace = false) {
  const points: number[] = [];
  const materials: number[] = [];
  // Rectangles run along X and a second vector in the YZ plane.
  function panel(center: V, w: number, h: number, angle: number, colour: V, roughness = 0, emission = 0) {
    const [x, y, z] = center;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const corner = (a: number, b: number) => [x + (a * w) / 2, y + (b * h * c) / 2, z + (b * h * s) / 2];
    points.push(
      ...corner(-1, -1),
      ...corner(1, -1),
      ...corner(1, 1),
      ...corner(-1, -1),
      ...corner(1, 1),
      ...corner(-1, 1),
    );
    const n: V = [0, -s, c];
    for (let i = 0; i < 2; i++)
      materials.push(...misMaterialRecord(colour, roughness, n, n, n, [emission, emission, emission]));
  }
  const white: V = [1, 1, 1];
  if (furnace) {
    // A diffuse white rear wall facing an otherwise uniformly emissive enclosure.
    panel([0, 0, 1], 2, 2, 0, white, 0, 2);
    for (const sign of [-1, 1]) {
      panel([0, sign, 0], 2, 2, Math.PI / 2, white, 0, 2);
      const start = points.length;
      panel([0, 0, sign], 2, 2, 0, white, 0, 2);
      for (let j = start; j < points.length; j += 3) [points[j], points[j + 2]] = [points[j + 2]!, points[j]!];
    }
    panel([0, 0, -1], 2, 2, 0, white);
  } else {
    for (const [i, width] of [0.09, 0.23, 0.53, 1.05].entries())
      panel([(i - 1.5) * 1.55, 1.65, -1.25], width, width, 0.36, white, 0, 1.5 / width ** 2);
    for (const [i, r] of [0.1, 0.23, 0.36, 0.55].entries()) {
      const y = 0.86 - i * 0.66;
      const z = 0.12 + i * 0.45;
      const tilt = (Math.atan2(1.65 - y, -1.25 - z) + Math.atan2(1.25 - y, 7 - z)) / 2;
      panel([0, y, z], 7, 0.76, -tilt, [0.91, 0.62, 0.32], r);
    }
    panel([0, 0, -2], 12, 8, 0, [0.08, 0.13, 0.2]);
    panel([0, -1.6, 0], 12, 10, Math.PI / 2, [0.15, 0.17, 0.2]);
  }
  const ids = Uint32Array.from({ length: points.length / 3 }, (_, i) => i);
  const xyz = new Float32Array(points);
  const tree = buildSahBvh(xyz, ids);
  const triangles = packSahBvhTriangles(xyz, ids);
  const owned: StorageBuffer[] = [];
  const upload = (data: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>) => {
    const b = storage(gpu, data.byteLength, 'read');
    owned.push(b);
    b.write(data);
    return b;
  };
  return {
    nodes: upload(tree.nodes),
    order: upload(tree.order),
    triangles: upload(triangles),
    materials: upload(new Float32Array(materials)),
    lights: furnace ? 10 : 8,
    dispose() {
      for (const b of owned) (b as StorageBuffer & { destroy?: () => void }).destroy?.();
    },
  };
}
