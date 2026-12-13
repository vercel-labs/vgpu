// Hamilton products in double precision, independent of the shader's cross-product shortcut.
function product([x, y, z, w]: number[], [a, b, c, d]: number[]) {
  return [
    w * a + x * d + y * c - z * b,
    w * b - x * c + y * d + z * a,
    w * c + x * b - y * a + z * d,
    w * d - x * a - y * b - z * c,
  ];
}
const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);
export function reference(joints: number[][], weights: number[], v: number[]) {
  const anchor = joints[weights.indexOf(Math.max(...weights))].slice(0, 4);
  const sum = Array<number>(8).fill(0);
  joints.forEach((q, i) => {
    const w = Math.max(weights[i], 0) * (dot(anchor, q) < 0 ? -1 : 1);
    q.forEach((x, k) => (sum[k] += w * x));
  });
  const n = Math.hypot(...sum.slice(0, 4));
  if (!n) return [v, v, [0, 0, 0, 1], [0, 0, 0, 0]];
  const real = sum.slice(0, 4).map((x) => x / n);
  const b = sum.slice(4).map((x) => x / n);
  const dual = b.map((x, i) => x - dot(real, b) * real[i]);
  const inv = real.map((x, i) => (i === 3 ? x : -x));
  const normal = product(product(real, [...v, 0]), inv).slice(0, 3);
  const t = product(dual, inv);
  return [normal.map((x, i) => x + 2 * t[i]), normal, real, dual];
}
