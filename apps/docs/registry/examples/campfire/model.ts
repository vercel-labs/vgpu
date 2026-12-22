import model from './campfire.model.json';

/** Rebuild the triangles that `demo/model.py` left out: grids for logs, subdivided icosahedra for the rest. */
export function campfireModel() {
  const vertices = Uint8Array.from(atob(model.vertices), (c) => c.charCodeAt(0));
  const indices: number[] = [];
  const triangle = (flip: boolean, a: number, b: number, c: number) => indices.push(a, flip ? c : b, flip ? b : c);
  const shapes = model.shapes as Record<string, readonly number[]>;
  for (const part of model.parts) {
    const { base, flip } = part;
    const shape = shapes[String(part.level)];
    if (shape) {
      for (let i = 0; i < shape.length; i += 3) triangle(flip, base + shape[i]!, base + shape[i + 1]!, base + shape[i + 2]!);
      continue;
    }
    const rows = part.rows!, cols = part.cols!;
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols; j++) {
      const a = base + i * cols + j, b = base + i * cols + ((j + 1) % cols);
      triangle(flip, a, b, b + cols);
      triangle(flip, a, b + cols, a + cols);
    }
  }
  const logs = model.parts.filter((p) => p.kind === 'log').map((p) => ({ a: p.a!, radius: p.radius!, b: p.b!, pad: 0 }));
  const stones = model.parts.filter((p) => p.kind === 'stone').map((p) => ({ center: p.center!, pad0: 0, size: p.size!, pad1: 0 }));
  const stoneCount = stones.length;
  while (stones.length < 24) stones.push({ center: [0, -9, 0], pad0: 0, size: [1, 1, 1], pad1: 0 });
  return { vertices, indices: Uint32Array.from(indices), props: { logs, stones, stoneCount, pad0: 0, pad1: 0, pad2: 0 } };
}
