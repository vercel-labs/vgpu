type V = [number, number, number];
export interface Mesh {
  positions: Float32Array<ArrayBuffer>;
  normals: Float32Array<ArrayBuffer>;
  indices: Uint32Array<ArrayBuffer>;
}

const add = (a: V, b: V, s = 1): V => [a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2]];
const unit = (a: V): V => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** A sphere, a cone, a cube and a ring standing on y = 0, with evenly spaced vertices `step` apart. */
export function shapes(step = 0.05): Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  // A grid of (u, v) in 0..1, counter-clockwise when u × v points outwards.
  function sheet(w: number, h: number, at: (u: number, v: number) => { p: V; n: V }) {
    const first = positions.length / 3;
    for (let j = 0; j <= h; j++)
      for (let i = 0; i <= w; i++) {
        const { p, n } = at(i / w, j / h);
        positions.push(...p);
        normals.push(...n);
      }
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const a = first + j * (w + 1) + i;
        const [b, c, d] = [a + 1, a + w + 1, a + w + 2];
        // Alternate the diagonal, so no direction is favoured.
        if ((i + j) & 1) indices.push(a, b, c, b, d, c);
        else indices.push(a, b, d, a, d, c);
      }
  }
  const lift = 0.004;
  // The six faces of a cube as (centre, u axis, v axis) with u × v = centre direction.
  const axes: [V, V, V][] = [
    [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    [
      [-1, 0, 0],
      [0, 0, 1],
      [0, 1, 0],
    ],
    [
      [0, 1, 0],
      [0, 0, 1],
      [1, 0, 0],
    ],
    [
      [0, -1, 0],
      [1, 0, 0],
      [0, 0, 1],
    ],
    [
      [0, 0, 1],
      [1, 0, 0],
      [0, 1, 0],
    ],
    [
      [0, 0, -1],
      [0, 1, 0],
      [1, 0, 0],
    ],
  ];
  {
    const r = 0.56;
    const c: V = [-1.32, r + lift, 0.02];
    const n = Math.round((Math.PI * r) / 2 / step);
    for (const [f, a, b] of axes)
      sheet(n, n, (u, v) => {
        // Equal angles keep the cells of the cube-sphere close to square.
        const s = Math.tan(((2 * u - 1) * Math.PI) / 4);
        const t = Math.tan(((2 * v - 1) * Math.PI) / 4);
        const d = unit(add(add(f, a, s), b, t));
        return { p: add(c, d, r), n: d };
      });
  }
  {
    const side = 0.96;
    const turn = -0.4;
    const spin = ([x, y, z]: V): V => [
      x * Math.cos(turn) + z * Math.sin(turn),
      y,
      z * Math.cos(turn) - x * Math.sin(turn),
    ];
    const n = Math.round(side / step);
    for (const [f, a, b] of axes)
      sheet(n, n, (u, v) => ({
        p: add([1.14, side / 2 + lift, -0.5], spin(add(add(f, a, 2 * u - 1), b, 2 * v - 1)), side / 2),
        n: spin(f),
      }));
  }
  {
    const r = 0.33;
    const h = 1.3;
    const c: V = [-0.16, lift, -0.42];
    const slope = Math.hypot(r, h);
    const rings = Math.round(slope / step);
    // Rings of a cone have fewer vertices towards the tip, stitched by angle.
    const point = (s: number, a: number): V => add(c, [r * (1 - s) * Math.sin(a), h * s, r * (1 - s) * Math.cos(a)]);
    const normal = (a: number): V => [(h / slope) * Math.sin(a), r / slope, (h / slope) * Math.cos(a)];
    const disc = Math.round(r / step);
    const loop = (sides: number, at: (a: number) => { p: V; n: V }) => {
      const first = positions.length / 3;
      for (let i = 0; i < sides; i++) {
        const { p, n } = at((2 * Math.PI * i) / sides);
        positions.push(...p);
        normals.push(...n);
      }
      return { first, sides };
    };
    const stitch = (low: { first: number; sides: number }, high: { first: number; sides: number }) => {
      let [i, j] = [0, 0];
      while (i < low.sides || j < high.sides) {
        const a = low.first + (i % low.sides);
        const b = high.first + (j % high.sides);
        if (j >= high.sides || (i < low.sides && (i + 1) / low.sides <= (j + 1) / high.sides)) {
          indices.push(a, low.first + (++i % low.sides), b);
        } else {
          indices.push(a, high.first + (++j % high.sides), b);
        }
      }
    };
    const sides = (radius: number) => Math.max(8, Math.round((2 * Math.PI * radius) / step));
    let below = loop(sides(r), (a) => ({ p: point(0, a), n: normal(a) }));
    for (let k = 1; k <= rings; k++) {
      const s = Math.min(k / rings, 0.997);
      const above = loop(sides(r * (1 - s)), (a) => ({ p: point(s, a), n: normal(a) }));
      stitch(below, above);
      below = above;
    }
    const down: V = [0, -1, 0];
    let outer = loop(sides(r), (a) => ({ p: point(0, -a), n: down }));
    for (let k = disc - 1; k > 0; k--) {
      const q = (r * k) / disc;
      const inner = loop(sides(q), (a) => ({ p: add(c, [-q * Math.sin(a), 0, q * Math.cos(a)]), n: down }));
      stitch(outer, inner);
      outer = inner;
    }
    const centre = positions.length / 3;
    positions.push(...c);
    normals.push(...down);
    for (let i = 0; i < outer.sides; i++) indices.push(outer.first + i, outer.first + ((i + 1) % outer.sides), centre);
    const tip = positions.length / 3;
    positions.push(...add(c, [0, h, 0]));
    normals.push(0, 1, 0);
    for (let i = 0; i < below.sides; i++) indices.push(below.first + i, below.first + ((i + 1) % below.sides), tip);
  }
  {
    const [big, small] = [0.56, 0.215];
    const c: V = [0.62, small + lift, 0.86];
    sheet(Math.round((2 * Math.PI * big) / step), Math.round((2 * Math.PI * small) / step), (u, v) => {
      const [a, b] = [2 * Math.PI * u, 2 * Math.PI * v];
      const out: V = [Math.sin(a), 0, Math.cos(a)];
      const n: V = [Math.cos(b) * out[0], Math.sin(b), Math.cos(b) * out[2]];
      return { p: add(add(c, out, big), n, small), n };
    });
  }
  return {
    positions: Float32Array.from(positions),
    normals: Float32Array.from(normals),
    indices: Uint32Array.from(indices),
  };
}
