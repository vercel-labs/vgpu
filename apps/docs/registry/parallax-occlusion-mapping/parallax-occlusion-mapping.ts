type Direction = readonly [number, number, number];
type Offset = readonly [number, number];
type Height = (offset: Offset) => number;

function finite(field: string, value: number) {
  if (!Number.isFinite(value)) throw new RangeError(`${field} must be finite`);
  return value;
}
const unit = (x: number) => Math.max(0, Math.min(1, x));
const steps = (name: string, x: number) => Math.min(128, Math.max(1, Math.round(finite(name, x))));

function along(name: string, v: Direction, scale: number) {
  v.forEach(x => finite(name, x));
  const slope = Math.max(0, finite('scale', scale)) / Math.max(v[2], 0.05);
  return (rise: number): Offset => [rise * slope * v[0], rise * slope * v[1]];
}

export function parallaxTrace(view: Direction, scale: number, minimum: number, maximum: number, height: Height) {
  const at = along('view', view, scale);
  const lo = steps('minimum', minimum);
  const hi = Math.max(lo, steps('maximum', maximum));
  const n = Math.round(hi - (hi - lo) * unit(view[2]));
  if (view[2] <= 0) return { depth: 0, offset: [0, 0] as Offset, samples: 0 };
  let previous = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const gap = 1 - t - unit(finite('height', height(at(-t))));
    if (gap <= 0) {
      const depth = i === 0 ? 0 : (i - 1 + previous / (previous - gap)) / n;
      return { depth, offset: at(-depth), samples: i + 1 };
    }
    previous = gap;
  }
  throw new Error('height below the bottom of the layer');
}

export function parallaxVisibility(light: Direction, depth: number, scale: number, count: number, height: Height) {
  const at = along('light', light, scale);
  const n = steps('count', count);
  const d = unit(finite('depth', depth));
  if (light[2] <= 0) return 0;
  let blocker = 0;
  for (let i = 1; i <= n && d > 0; i++) {
    const rise = d * i / n;
    const h = unit(finite('height', height(at(rise))));
    blocker = Math.max(blocker, (h - (1 - d + rise)) * n / i);
  }
  return 1 - unit(blocker);
}
