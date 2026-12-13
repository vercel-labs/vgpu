export type MomentShadowVector = readonly [number, number, number, number];

function normalized(z: number, field: string) {
  if (!Number.isFinite(z)) throw new RangeError(`${field} must be finite`);
  return Math.min(1, Math.max(0, z));
}

export function momentShadowEncodeCpu(z: number): MomentShadowVector {
  const x = normalized(z, 'z');
  return [x, x ** 2, x ** 3, x ** 4];
}

// Algorithm 2: solve the Hankel system by Cramer's rule, then integrate the
// Lagrange basis of each node below the receiver. No factorization shared with WGSL.
type Triple = [number, number, number];
function det([a, b, c]: Triple, [d, e, f]: Triple, [g, h, i]: Triple) {
  return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
}
export function momentShadowCpu(m: MomentShadowVector, receiver: number): number {
  const t = normalized(receiver, 'receiver');
  if (!m.every(Number.isFinite)) throw new RangeError('moments must be finite');
  const bias = (x: number) => x * (1 - 2e-6) + 1e-6;
  const a = bias(m[0]),
    b = bias(m[1]),
    c = bias(m[2]),
    d = bias(m[3]);
  const v = Math.max(0, b - a * a);
  const fallback = () => (t <= a ? 1 : v / (v + (t - a) ** 2));
  const x: Triple = [1, a, b],
    y: Triple = [a, b, c],
    z: Triple = [b, c, d],
    r: Triple = [1, t, t * t];
  const determinant = det(x, y, z);
  if (v <= 1e-8 || determinant <= 1e-8 * v) return fallback();
  const k = det(r, y, z),
    l = det(x, r, z),
    q = det(x, y, r);
  const disc = l * l - 4 * q * k;
  if (Math.abs(q) < 1e-8 * determinant || disc <= 0) return fallback();
  const roots = [(-l - Math.sqrt(disc)) / (2 * q), (-l + Math.sqrt(disc)) / (2 * q)];
  if (roots.some((node) => Math.abs(node - t) < 1e-7)) return fallback();
  let visible = 1;
  for (const [node, other] of [
    [roots[0]!, roots[1]!],
    [roots[1]!, roots[0]!],
  ] as const) {
    if (node < t) visible -= (b - (other + t) * a + other * t) / ((node - other) * (node - t));
  }
  return normalized(visible, 'visibility');
}
