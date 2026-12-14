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

/** Offline fixture generator for the third-order zenith test. Use 2,000,000 paths.
 * Null collisions sample the exponential free flight without a table or a step grid.
 * Draw the outgoing direction uniformly for Rayleigh, from HG for aerosol, and
 * cosine-weighted for the ground. A ground reflection counts as one event. */
export function brunetonZenithIntegral(paths: number): V {
  let seed = 179;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return (seed + 0.5) / 4294967296;
  };
  const sun: V = [0, 0.6, 0.8];
  function sample(axis: V, cosine: number): V {
    const phi = random() * 2 * Math.PI;
    const sin = Math.sqrt(1 - cosine * cosine);
    const [x, y, z] = axis;
    const length = Math.hypot(x, y);
    const u: V = length > 0 ? [-y / length, x / length, 0] : [1, 0, 0];
    const v: V = [-z * u[1], z * u[0], x * u[1] - y * u[0]];
    return move(move(move([0, 0, 0], axis, cosine), u, sin * Math.cos(phi)), v, sin * Math.sin(phi));
  }
  function estimate(i: number) {
    const majorant = beta[i]! + 0.00444 + absorption[i]!;
    let total = 0;
    for (let path = 0; path < paths; path++) {
      let p: V = [0, 6360.002, 0],
        v: V = [0, 1, 0];
      let weight = 1;
      for (let order = 1; order <= 3; order++) {
        const [hit] = chord(p, v, R);
        const end = hit > 1e-7 ? hit : chord(p, v, top)[1];
        let d = 0,
          h = 0;
        while ((d -= Math.log(random()) / majorant) < end) {
          h = Math.max(0, Math.hypot(...move(p, v, d)) - R);
          if (random() * majorant < extinction(h, i)) break;
        }
        if (d >= end) {
          if (!(hit > 1e-7)) break;
          p = move(p, v, hit);
          const normal = move([0, 0, 0], p, 1 / R);
          weight *= 0.1;
          total += (weight * Math.max(0, dot(normal, sun)) * direct(p, sun, i)) / Math.PI;
          v = sample(normal, Math.sqrt(random()));
        } else {
          p = move(p, v, d);
          const r = beta[i]! * Math.exp(-h / 8),
            m = 0.003996 * Math.exp(-h / 1.2);
          const [pr, pm] = brunetonPhase(dot(v, sun));
          weight /= extinction(h, i);
          total += weight * (r * pr + m * pm) * direct(p, sun, i);
          weight *= r + m;
          if (random() * (r + m) < r) {
            const c = 2 * random() - 1;
            weight *= 0.75 * (1 + c * c);
            v = sample(v, c);
          } else {
            const g = 0.8;
            const c = (1 + g * g - ((1 - g * g) / (1 - g + 2 * g * random())) ** 2) / (2 * g);
            weight *= (1.5 * (1 + c * c)) / (2 + g * g);
            v = sample(v, c);
          }
        }
      }
    }
    return total / paths;
  }
  return [estimate(0), estimate(1), estimate(2)];
}
