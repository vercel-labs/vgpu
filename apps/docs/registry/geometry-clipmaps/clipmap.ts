import type { Gpu } from 'vgpu';

type Pair = readonly [number, number];
export interface ClipmapGrid { camera: Pair; size: number; levels: number }
export interface ClipmapPoint { xz: Pair; relative: Pair; level: number; blend: number }

function dimensions(size: number, levels: number) {
  if (!Number.isInteger(size) || size < 32 || size > 512 || size % 4) throw new RangeError('size must be a multiple of four in [32,512]');
  if (!Number.isInteger(levels) || levels < 1 || levels > 16) throw new RangeError('levels must be in [1,16]');
  return 6 * size ** 2 * (1 + 0.75 * (levels - 1));
}
function validate(camera: Pair) {
  if (!Array.isArray(camera) || camera.length !== 2 || !Array.from(camera).every(x => Number.isFinite(x) && Math.abs(x) <= 2**20)) {
    throw new RangeError('camera needs two finite coordinates within ±2^20');
  }
}
export function clipmapBlendCpu(distance: number, size: number) {
  dimensions(size, 1);
  if (!Number.isFinite(distance)) throw new RangeError('distance must be finite');
  const t = Math.min(1, Math.max(0, (distance - 3*size/8) / (size/8 - 2)));
  return t*t*(3-2*t);
}

// Enumerate rows, shortening only those passing through the child square.
export function clipmapVertexCpu({ size, levels, camera }: ClipmapGrid, index: number): ClipmapPoint {
  validate(camera);
  const count = dimensions(size, levels);
  if (!Number.isInteger(index) || index < 0 || index >= count) throw new RangeError('index outside clipmap');
  let cell = Math.floor(index / 6), level = 0;
  while (cell >= size**2 * (level ? 0.75 : 1)) {
    cell -= size**2 * (level ? 0.75 : 1);
    level++;
  }
  const s = 2**level;
  const center = camera.map(x => 2 * Math.floor(x / (2*s)));
  const hole = camera.map((x,j) => Math.floor(x/s) - center[j]! + size/4);
  let row = 0;
  for (;;) {
    const cut = level > 0 && row >= hole[1]! && row < hole[1]! + size/2;
    const width = cut ? size/2 : size;
    if (cell < width) {
      if (cut && cell >= hole[0]!) cell += size/2;
      break;
    }
    cell -= width;
    row++;
  }
  const corner = [[0,0],[0,1],[1,1],[0,0],[1,1],[1,0]][index%6]!;
  const point = [cell,row].map((v,j) => v + corner[j]! + center[j]! - size/2);
  const distance = Math.max(...point.map((x,j) => Math.abs(x - camera[j]!/s)));
  const blend = level === levels-1 ? 0 : clipmapBlendCpu(distance,size);
  const [x,z] = point.map(x => s*(x - blend * Math.abs(x%2)));
  return { xz: [x!,z!], relative: [x!-camera[0],z!-camera[1]], level, blend };
}

// Geometry is synthesized by vertex_index. No device allocation is needed.
export function createGeometryClipmaps(_gpu: Gpu, { levels = 8, size = 128 } = {}) {
  const vertices = dimensions(size, levels);
  let disposed = false;
  return {
    vertices,
    uniform(camera: Pair): ClipmapGrid {
      if (disposed) throw new Error('geometry clipmaps disposed');
      validate(camera);
      return { camera: [camera[0],camera[1]], size, levels };
    },
    dispose() { disposed = true; },
  } as const;
}
