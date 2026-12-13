/** Direct integration in Cartesian coordinates. No textures, symmetry mapping or cached optical depth.
 * Each additional bounce multiplies the cost by directions × steps; use two for routine checks. */
type V = [number, number, number];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const move = (a: V, b: V, d: number): V => [a[0] + b[0] * d, a[1] + b[1] * d, a[2] + b[2] * d];
const R = 6360,
  top = R + 60;
const beta = [0.005802, 0.013558, 0.0331],
  absorption = [0.00065, 0.001881, 0.000085];
export function brunetonPhase(c: number, g = 0.8): [number, number] {
  const ray = (3 * (1 + c * c)) / (16 * Math.PI);
  return [ray, (ray * 2 * (1 - g * g)) / ((2 + g * g) * (1 + g * g - 2 * g * c) ** 1.5)];
}
function chord(p: V, v: V, radius: number) {
  const b = dot(p, v),
    half = Math.sqrt(b * b + radius * radius - dot(p, p));
  return [-b - half, -b + half] as const;
}
function extinction(h: number, i: number) {
  return (
    beta[i]! * Math.exp(-h / 8) + 0.00444 * Math.exp(-h / 1.2) + absorption[i]! * Math.max(0, 1 - Math.abs(h - 25) / 15)
  );
}
function direct(p: V, sun: V, i: number) {
  const cos = dot(p, sun) / Math.hypot(...p);
  const offset = cos + Math.sqrt(Math.max(0, 1 - (R * R) / dot(p, p)));
  if (offset <= -0.004675) return 0;
  const dt = chord(p, sun, top)[1] / 48;
  let tau = 0;
  for (let j = 0; j < 48; j++) tau += dt * extinction(Math.max(0, Math.hypot(...move(p, sun, dt * (j + 0.5))) - R), i);
  return Math.exp(-tau) * Math.min(1, 0.5 + offset / 0.00935);
}
export function brunetonReference(eye: V, view: V, sun: V, orders = 2, directions = 48): V {
  function integrate(p: V, v: V, order: number, channel: number, primary: boolean): number {
    const [entry, exit] = chord(p, v, top);
    if (!(exit > 0)) return 0;
    const [hit] = chord(p, v, R);
    const start = Math.max(entry, 0),
      ground = hit >= 0,
      end = ground ? hit : exit;
    const n = primary ? 80 : 20;
    let throughput = 1,
      result = 0;
    for (let j = 0; j < n; j++) {
      const d = start + ((end - start) * j) / n,
        dt = (end - start) / n;
      const x = move(p, v, d + dt / 2),
        h = Math.max(0, Math.hypot(...x) - R);
      const r = beta[channel]! * Math.exp(-h / 8),
        m = 0.003996 * Math.exp(-h / 1.2);
      function kernel(w: V) {
        const [pr, pm] = brunetonPhase(dot(v, w));
        return r * pr + m * pm;
      }
      let source = direct(x, sun, channel) * kernel(sun);
      if (order > 1) {
        for (let k = 0; k < directions; k++) {
          const y = (2 * k + 1) / directions - 1,
            a = k * 2.399963229728653,
            t = Math.sqrt(1 - y * y);
          const w: V = [t * Math.cos(a), y, t * Math.sin(a)];
          source += ((4 * Math.PI) / directions) * kernel(w) * integrate(x, w, order - 1, channel, false);
        }
      }
      const half = Math.exp((-extinction(h, channel) * dt) / 2);
      result += throughput * half * source * dt;
      throughput *= half * half;
    }
    if (ground && !primary) {
      const x = move(p, v, end);
      result += ((throughput * 0.1) / Math.PI) * Math.max(0, dot(x, sun) / R) * direct(x, sun, channel);
    }
    return result;
  }
  return [0, 1, 2].map((i) => integrate(eye, view, orders, i, true)) as V;
}
