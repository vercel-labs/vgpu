// Independent O(N²) reference: accumulate unordered pairs in double precision.
export function sphReference(p: number[], v: number[], dt: number, gravity: readonly number[]) {
  const h = 1.25,
    mass = 2,
    rest = 1,
    stiffness = 32,
    mu = 0.7;
  const density = Array(p.length / 4).fill(0) as number[];
  const a = v.map(() => 0);
  const axes = [0, 1, 2];
  function pairs(visit: (i: number, j: number, r: number) => void) {
    for (let i = 0; i < p.length; i += 4) {
      for (let j = i; j < p.length; j += 4) {
        const r = Math.hypot(...axes.map((k) => p[i + k]! - p[j + k]!));
        if (r < h) visit(i, j, r);
      }
    }
  }
  pairs((i, j, r) => {
    const d = (mass * 315 * (h * h - r * r) ** 3) / (64 * Math.PI * h ** 9);
    density[i / 4] = density[i / 4]! + d;
    if (i !== j) density[j / 4] = density[j / 4]! + d;
  });
  const pressure = density.map((d) => stiffness * Math.max(0, d - rest));
  pairs((i, j, r) => {
    if (i === j) return;
    const scale = (45 * mass * (h - r)) / (Math.PI * h ** 6 * density[i / 4]! * density[j / 4]!);
    for (const k of axes) {
      const direction = r ? (p[i + k]! - p[j + k]!) / r : 0;
      const push = (direction * (h - r) * (pressure[i / 4]! + pressure[j / 4]!)) / 2;
      const change = scale * (push + mu * (v[j + k]! - v[i + k]!));
      a[i + k] = a[i + k]! + change;
      a[j + k] = a[j + k]! - change;
    }
  });
  for (let i = 0; i < p.length; i++) {
    if (i % 4 === 3) continue;
    const speed = v[i]! + dt * (gravity[i % 4]! + a[i]!);
    const reach = h / 4; // The reference box is five units wide on every axis.
    const clearance = speed < 0 ? p[i]! : 5 - p[i]!;
    const incident = Math.sign(speed) * Math.min(Math.abs(speed), reach / dt);
    v[i] = clearance <= reach * 1.000001 ? -0.4 * incident : incident;
    p[i] = p[i]! + dt * v[i]!;
  }
  return density;
}
