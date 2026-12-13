// Lottes 2009. Evaluate one discrete pixel from a clamp-to-edge RGB sampler.
export function reference(read: (x: number, y: number) => number[], x: number, y: number) {
  const at = (u: number, v: number) => read(x + u, y + v);
  const l = (u: number, v: number) => at(u,v)[0]! + at(u,v)[1]! * 587 / 299;
  const centre = at(0,0);
  const m = l(0,0);
  const ring = [l(-1,0), l(1,0), l(0,-1), l(0,1)];
  const peak = Math.max(m,...ring);
  const range = peak - Math.min(m,...ring);
  if (range < Math.max(1 / 16, peak / 8)) return centre;
  const axis = [-1,0,1];
  function curvature(horizontal: boolean) {
    const sample = (u: number, v: number) => horizontal ? l(u,v) : l(v,u);
    return axis.reduce((sum,u) => sum + (2 - Math.abs(u)) * Math.abs(sample(u,-1) + sample(u,1) - 2 * sample(u,0)), 0);
  }
  const horizontal = curvature(true) >= curvature(false);
  const normal = (n: number) => horizontal ? l(0,n) : l(n,0);
  const side = Math.abs(normal(-1) - m) >= Math.abs(normal(1) - m) ? -1 : 1;
  const other = normal(side);
  const midpoint = (m + other) / 2;
  function endpoint(sign: number) {
    for (let i = 1; i <= 8; i++) {
      const t = i * sign;
      const mean = horizontal ? (l(t,0) + l(t,side))/2 : (l(0,t) + l(side,t))/2;
      if (Math.abs(mean - midpoint) >= Math.abs(other - m)/4) return { i, mean };
    }
    return { i: 9, mean: midpoint };
  }
  const [a,b] = [endpoint(1),endpoint(-1)].sort((a,b) => a.i - b.i);
  const shift = (a!.mean - midpoint) * (m - midpoint) < 0 ? 0.5 - a!.i / (a!.i + b!.i) : 0;
  const pair = horizontal ? at(0,side) : at(side,0);
  const contrast = Math.abs(m - ring.reduce((a,b) => a + b) / 4);
  const weight = Math.min(0.75, Math.max(0, (4 * contrast / range - 1) / 3));
  const box = axis.flatMap(u => axis.map(v => at(u,v)));
  return centre.map((v,c) => {
    if (c === 3) return v;
    const shifted = v + shift * (pair[c]! - v);
    return shifted + weight * (box.reduce((s,p) => s + p[c]!,0) / 9 - shifted);
  });
}
