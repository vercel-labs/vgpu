import type { Model } from './scene';

interface Part {
  name: string;
  kind: 'position' | 'normal' | 'index';
  count: number;
  bytes: number;
}

/** Reads the packed model: 16-bit positions, octahedral normals and delta-coded triangles, gzipped. */
export async function unpackModel(packed: ArrayBuffer): Promise<Model> {
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  if (new TextDecoder().decode(bytes.subarray(0, 4)) !== 'SSS1') throw new Error('model: not a packed model');
  const length = new DataView(bytes.buffer).getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + length))) as {
    lo: number[];
    size: number;
    centimetre: number;
    parts: Part[];
  };
  let at = 8 + length;
  const read: Record<string, Float32Array | Uint32Array> = {};
  for (const { name, kind, count, bytes: size } of head.parts) {
    const data = bytes.subarray(at, at + size);
    at += size;
    // Values are stored byte by byte: all lowest bytes first, then the next ones. Each column follows the last.
    const width = kind === 'normal' ? 2 : 4;
    const values = size / width;
    const value = (i: number) => {
      let v = 0;
      for (let b = 0; b < width; b++) v |= data[i + b * values]! << (8 * b);
      return v;
    };
    const columns = kind === 'normal' ? 2 : 3;
    const rows = values / columns;
    if (kind === 'normal') {
      const out = new Float32Array(3 * count);
      for (let i = 0; i < count; i++) {
        let x = ((value(i) << 16) >> 16) / 32767;
        let y = ((value(i + rows) << 16) >> 16) / 32767;
        const z = 1 - Math.abs(x) - Math.abs(y);
        if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
        const l = Math.hypot(x, y, z);
        out.set([x / l, y / l, z / l], 3 * i);
      }
      read[name] = out;
      continue;
    }
    const out = kind === 'index' ? new Uint32Array(values) : new Float32Array(values);
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let i = 0; i < rows; i++) {
        const v = value(i + c * rows) >>> 0;
        sum += v & 1 ? -(v + 1) / 2 : v / 2;
        out[3 * i + c] = kind === 'index' ? sum : head.lo[c]! + (sum / 65535) * head.size;
      }
    }
    read[name] = out;
  }
  return {
    positions: read.positions as Float32Array,
    normals: read.normals as Float32Array,
    indices: read.indices as Uint32Array,
    proxy: { positions: read.proxyPositions as Float32Array, indices: read.proxyIndices as Uint32Array },
    centimetre: head.centimetre,
  };
}
