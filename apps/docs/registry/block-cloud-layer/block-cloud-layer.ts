type V = readonly [number, number, number];
export interface BlockCloudLayerBox {
  readonly center: V;
  readonly halfSize: V;
  readonly velocity?: V;
}
function vector(name: string, x: V) {
  if (x?.length !== 3 || !x.every((n) => Number.isFinite(Math.fround(n)))) throw new RangeError(name);
}
function validate(box: BlockCloudLayerBox) {
  vector('center', box.center);
  vector('halfSize', box.halfSize);
  if (box.halfSize.some((n) => Math.fround(n) <= 0)) throw new RangeError('halfSize');
  if (box.velocity !== undefined) vector('velocity', box.velocity);
}
/** Local proportions of three contiguous terraces. Center is the centre of the base slab. */
export function blockCloudLayerCluster(
  center: V,
  size: V = [12, 3, 5],
  velocity: V = [0.3, 0, 0]
): BlockCloudLayerBox[] {
  vector('center', center);
  vector('size', size);
  vector('velocity', velocity);
  if (size.some((n) => n <= 0)) throw new RangeError('size');
  const [w, h, d] = size;
  const slab = (
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number
  ): BlockCloudLayerBox => ({
    center: [center[0] + x * w, center[1] + y * h, center[2] + z * d],
    halfSize: [(width * w) / 2, (height * h) / 2, (depth * d) / 2],
    velocity: [...velocity],
  });
  const boxes = [
    slab(0, 0, 0, 1, 0.25, 1),
    slab(-0.08, 0.3125, 0.02, 0.68, 0.375, 0.82),
    slab(0.04, 0.6875, -0.04, 0.32, 0.375, 0.55),
  ];
  boxes.forEach(validate);
  return boxes;
}
export function blockCloudLayerPack(boxes: readonly BlockCloudLayerBox[]) {
  if (!boxes.length) throw new RangeError('boxes');
  boxes.forEach(validate);
  const data = new Float32Array(12 * boxes.length);
  boxes.forEach((box, i) => {
    data.set(box.center, 12 * i);
    data.set(box.halfSize, 12 * i + 4);
    if (box.velocity) data.set(box.velocity, 12 * i + 8);
  });
  return data;
}
/** Test each facing rectangle separately rather than intersecting slab intervals. */
export function blockCloudLayerTraceCpu(
  boxes: readonly BlockCloudLayerBox[],
  origin: V,
  direction: V,
  time = 0,
  limit = 1e6
) {
  vector('origin', origin);
  vector('direction', direction);
  if (!direction.some((n) => n !== 0)) throw new RangeError('direction');
  if (!Number.isFinite(time)) throw new RangeError('time');
  if (!Number.isFinite(limit) || limit <= 0) throw new RangeError('limit');
  let distance = limit,
    hit = false,
    normal: V = [0, 0, 0];
  for (const box of boxes) {
    validate(box);
    const delta = box.center.map((c, i) => c + (box.velocity?.[i] ?? 0) * time - origin[i]!);
    for (const axis of [0, 1, 2]) {
      const d = direction[axis]!;
      if (!d) continue;
      const sign = -Math.sign(d);
      const t = (delta[axis]! + sign * box.halfSize[axis]!) / d;
      if (t < 0 || t > distance || (hit && t === distance)) continue;
      if (delta.some((v, i) => i !== axis && Math.abs(t * direction[i]! - v) > box.halfSize[i]!)) continue;
      const n: [number, number, number] = [0, 0, 0];
      n[axis] = sign;
      normal = n;
      distance = t;
      hit = true;
    }
  }
  return { hit, distance, normal };
}
export function blockCloudLayerLightCpu(normal: V, toSun: V, shade: V, lit: V): V {
  vector('normal', normal);
  vector('toSun', toSun);
  vector('shade', shade);
  vector('lit', lit);
  if (Math.abs(Math.hypot(...normal) - 1) > 1e-5) throw new RangeError('normal');
  if (Math.abs(Math.hypot(...toSun) - 1) > 1e-5) throw new RangeError('toSun');
  const t = Math.min(
    1,
    Math.max(
      0,
      normal.reduce((a, n, i) => a + n * toSun[i]!, 0)
    )
  );
  const c = (i: number) => shade[i]! * (1 - t) + lit[i]! * t;
  return [c(0), c(1), c(2)];
}

/** Full-pixel differentials of the unnormalised ray; return unit ray for this tap. */
export function blockCloudLayerSampleCpu(direction: V, dx: V, dy: V, tap: number): V {
  vector('direction', direction);
  vector('dx', dx);
  vector('dy', dy);
  if (!Number.isInteger(tap) || tap < 0 || tap > 3) throw new RangeError('tap');
  let x = -0.375,
    y = -0.125;
  for (let i = 0; i < tap; i++) [x, y] = [-y, x];
  const r = direction.map((v, i) => v + x * dx[i]! + y * dy[i]!);
  const len = Math.hypot(...r);
  if (!len) throw new RangeError('direction');
  return [r[0]! / len, r[1]! / len, r[2]! / len];
}
