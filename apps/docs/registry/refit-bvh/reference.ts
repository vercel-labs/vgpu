// The contract without a tree: try every shape. Written from the contract in 64-bit floats, and it
// shares no code with the shader. A box is met by clipping the ray with its six planes one by one.
export interface Shape { readonly center: readonly number[]; readonly half: readonly number[]; readonly turn: readonly number[]; readonly radius: number; readonly absent?: boolean }
export interface TestRay { readonly origin: readonly number[]; readonly direction: readonly number[]; readonly tMin: number; readonly tMax: number }

export function axes([x, y, z, w]: readonly number[]) {
  const [a, b, c, d] = [x!, y!, z!, w!];
  return [
    [1 - 2 * (b * b + c * c), 2 * (a * b + d * c), 2 * (a * c - d * b)],
    [2 * (a * b - d * c), 1 - 2 * (a * a + c * c), 2 * (b * c + d * a)],
    [2 * (a * c + d * b), 2 * (b * c - d * a), 1 - 2 * (a * a + b * b)],
  ];
}
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

/** Where the ray first touches the shape grown by `grow`, within its range, or Infinity. */
export function meet(ray: TestRay, shape: Shape, grow = 0): number {
  if (shape.absent) return Infinity;
  const o = ray.origin.map((v, k) => v - shape.center[k]!), d = ray.direction;
  let t0 = ray.tMin, t1 = ray.tMax;
  if (shape.radius > 0) {
    const a = dot(d, d), b = dot(o, d) / a, r = shape.radius + grow, h = b * b - (dot(o, o) - r * r) / a;
    if (h < 0) return Infinity;
    t0 = Math.max(t0, -b - Math.sqrt(h));
    t1 = Math.min(t1, -b + Math.sqrt(h));
  } else axes(shape.turn).forEach((axis, k) => {
    for (const side of [1, -1]) {
      const speed = side * dot(axis, d), gap = shape.half[k]! + grow - side * dot(axis, o);
      if (speed > 0) t1 = Math.min(t1, gap / speed);
      else if (speed < 0) t0 = Math.max(t0, gap / speed);
      else if (gap < 0) t1 = -Infinity;
    }
  });
  return t0 <= t1 ? t0 : Infinity;
}

export function closest(ray: TestRay, shapes: readonly Shape[], grow = 0) {
  let t = Infinity, item = -1;
  shapes.forEach((shape, i) => { const at = meet(ray, shape, grow); if (at < t) { t = at; item = i; } });
  return { t, item };
}
