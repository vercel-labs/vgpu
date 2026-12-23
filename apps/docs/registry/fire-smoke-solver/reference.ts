/**
 * The same step in doubles on the CPU, written from the equations in meta.ts. The pressure is solved to
 * the end by conjugate gradients, so it shares no multigrid with the shaders. Small grids only.
 */
export interface ReferenceEmitter {
  center: readonly number[]; radius: readonly number[]; softness: number; velocity: readonly number[]; push: number;
  fuel: number; smoke: number; temperature: number;
}
export interface ReferenceGas {
  gravity: number; ambient: number; smokeWeight: number; swirl: number; wind: readonly number[]; windRate: number;
  burnRate: number; heat: number; cooling: number; flameLife: number; smokeYield: number; smokeLife: number; expansion: number; mixing: number;
}
type V3 = [number, number, number];
const AXES = [0, 1, 2] as const;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class FireSmokeReference {
  readonly gas: Float64Array;
  velocity: Float64Array;
  private readonly faces: V3;
  constructor(readonly size: V3, readonly cell: number, readonly origin: V3, readonly solid: (q: V3) => boolean, readonly closed: ReadonlySet<string>) {
    this.faces = size.map((n) => n + 1) as V3;
    this.gas = new Float64Array(4 * size[0] * size[1] * size[2]);
    this.velocity = new Float64Array(3 * this.faces[0] * this.faces[1] * this.faces[2]);
  }
  private at(q: V3, n: V3) { return clamp(q[0], 0, n[0] - 1) + n[0] * (clamp(q[1], 0, n[1] - 1) + n[1] * clamp(q[2], 0, n[2] - 1)); }
  /** Linear read of one channel at p, in units of texels, texel centres on halves, clamped at the edge. */
  private read(field: Float64Array, stride: number, channel: number, n: V3, p: V3) {
    const base = p.map((v) => Math.floor(v - 0.5)) as V3;
    let sum = 0;
    for (let k = 0; k < 8; k++) {
      let w = 1;
      const q = [...base] as V3;
      for (const a of AXES) {
        const f = p[a] - 0.5 - base[a], far = (k >> a) & 1;
        w *= far ? f : 1 - f;
        q[a] += far;
      }
      sum += w * field[stride * this.at(q, n) + channel]!;
    }
    return sum;
  }
  private speed(p: V3): V3 {
    return AXES.map((a) => { const q = [...p] as V3; q[a] += 0.5; return this.read(this.velocity, 3, a, this.faces, q); }) as V3;
  }
  private follow(p: V3, h: number): V3 {
    const first = this.speed(p);
    const half = this.speed(p.map((v, a) => v + 0.5 * h * first[a]!) as V3);
    return p.map((v, a) => v + h * half[a]!) as V3;
  }
  private each(n: V3, visit: (q: V3, i: number) => void) {
    for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) visit([x, y, z], x + n[0] * (y + n[1] * z));
  }
  /**
   * Backward, forward again, half the difference back, unless that leaves the range of the eight sources.
   * What comes from outside the box is `fresh`: clean air, moving with the wind.
   */
  private carry(field: Float64Array, stride: number, channel: number, n: V3, place: (q: V3) => V3, shift: V3, h: number, fresh: number) {
    const hat = new Float64Array(n[0] * n[1] * n[2]);
    const moved = (p: V3) => p.map((v, a) => v + shift[a]!) as V3;
    const outside = (p: V3) => p.some((v, a) => v <= 0 || v >= this.size[a]!);
    this.each(n, (q, i) => { const from = this.follow(place(q), -h); hat[i] = outside(from) ? fresh : this.read(field, stride, channel, n, moved(from)); });
    const out = new Float64Array(hat.length);
    this.each(n, (q, i) => {
      const from = this.follow(place(q), -h);
      if (outside(from)) { out[i] = fresh; return; }
      const value = hat[i]! + 0.5 * (field[stride * i + channel]! - this.read(hat, 1, 0, n, moved(this.follow(place(q), h))));
      const base = moved(from).map((v) => Math.floor(v - 0.5)) as V3;
      let low = Infinity, high = -Infinity;
      for (let k = 0; k < 8; k++) {
        const v = field[stride * this.at(base.map((b, a) => b + ((k >> a) & 1)) as V3, n) + channel]!;
        low = Math.min(low, v); high = Math.max(high, v);
      }
      out[i] = value >= low && value <= high ? value : hat[i]!;
    });
    return out;
  }
  private mask(e: ReferenceEmitter, p: V3) {
    return 1 - smooth(1 - e.softness, 1, Math.hypot(...p.map((v, a) => (v - e.center[a]!) / e.radius[a]!)));
  }
  /** How open the face below cell q along an axis is; 2 at an open side of the box (zero pressure half a cell away). */
  private open(q: V3, a: 0 | 1 | 2): number {
    if (q[a] === 0) return this.closed.has('-' + 'xyz'[a]) ? 0 : 2;
    if (q[a] === this.size[a]) return this.closed.has('+' + 'xyz'[a]) ? 0 : 2;
    const below = [...q] as V3;
    below[a]--;
    return this.solid(q) || this.solid(below) ? 0 : 1;
  }
  step(dt: number, gas: ReferenceGas, emitters: readonly ReferenceEmitter[]) {
    const { size: n, faces, cell: h, origin } = this;
    const reach = dt / h;
    const cells = n[0] * n[1] * n[2];
    const centre = (q: V3) => q.map((v) => v + 0.5) as V3;
    const moved = [0, 1, 2, 3].map((c) => this.carry(this.gas, 4, c, n, centre, [0, 0, 0], reach, 0));
    const speeds = AXES.map((a) => {
      const shift: V3 = [0, 0, 0];
      shift[a] = 0.5;
      return this.carry(this.velocity, 3, a, faces, (q) => q.map((v, b) => v + (a === b ? 0 : 0.5)) as V3, shift, reach, gas.wind[a]!);
    });
    this.velocity = new Float64Array(this.velocity.length);
    for (const a of AXES) speeds[a]!.forEach((v, i) => { this.velocity[3 * i + a] = v; });

    const wanted = new Float64Array(cells);
    this.each(n, (q, i) => {
      const world = q.map((v, a) => origin[a]! + (v + 0.5) * h) as V3;
      let [t, smoke, fuel, flame] = moved.map((f) => Math.max(0, f[i]!)) as [number, number, number, number];
      for (const e of emitters) {
        const m = this.mask(e, world);
        if (m <= 0) continue;
        fuel = Math.min(fuel + e.fuel * m * dt, 1);
        smoke += e.smoke * m * dt;
        t += (Math.max(t, e.temperature) - t) * (1 - Math.exp(-12 * m * dt));
      }
      const air = clamp(1 - fuel * gas.mixing, 0, 1);
      const burnt = fuel * (1 - Math.exp(-gas.burnRate * air * dt)) * smooth(250, 450, t);
      fuel -= burnt;
      t = Math.min(t + gas.heat * burnt, 3000);
      const spent = flame * (1 - Math.exp(-dt / gas.flameLife));
      flame += burnt - spent;
      smoke = (smoke + gas.smokeYield * spent) * Math.exp(-dt / gas.smokeLife);
      const k = t / 1000;
      t = (1000 * k) / Math.cbrt(1 + 3 * gas.cooling * dt * k ** 3);
      const kept = this.solid(q) ? 0 : 1;
      [t, smoke, fuel, flame].forEach((v, c) => { this.gas[4 * i + c] = v * kept; });
      wanted[i] = (gas.expansion * burnt) / dt;
    });

    const middle = (q: V3) => {
      const c = q.map((v, a) => clamp(v, 0, n[a]! - 1)) as V3;
      return AXES.map((a) => { const up = [...c] as V3; up[a]++; return 0.5 * (this.velocity[3 * this.at(c, faces) + a]! + this.velocity[3 * this.at(up, faces) + a]!); });
    };
    const curl = new Float64Array(4 * cells);
    const by = (q: V3, a: 0 | 1 | 2, d: number) => { const r = [...q] as V3; r[a] += d; return r; };
    this.each(n, (q, i) => {
      const [dx, dy, dz] = AXES.map((a) => { const up = middle(by(q, a, 1)), low = middle(by(q, a, -1)); return up.map((v, c) => (v - low[c]!) / (2 * h)); }) as [number[], number[], number[]];
      const w = [dy[2]! - dz[1]!, dz[0]! - dx[2]!, dx[1]! - dy[0]!];
      curl.set([...w, Math.hypot(...w)], 4 * i);
    });
    const swirl = (q: V3) => {
      const g = AXES.map((a) => curl[4 * this.at(by(q, a, 1), n) + 3]! - curl[4 * this.at(by(q, a, -1), n) + 3]!);
      const length = Math.hypot(...g) + 1e-3, w = curl.subarray(4 * this.at(q, n), 4 * this.at(q, n) + 3);
      const [x, y, z] = g.map((v) => v / length) as V3;
      return [y * w[2]! - z * w[1]!, z * w[0]! - x * w[2]!, x * w[1]! - y * w[0]!];
    };
    const lift = (q: V3) => { const i = 4 * this.at(q, n), t = this.gas[i]!; return gas.gravity * (t / (t + gas.ambient) - gas.smokeWeight * this.gas[i + 1]!); };
    const pushed = this.velocity.slice();
    this.each(faces, (q, i) => {
      const here = swirl(q);
      for (const a of AXES) {
        let v = this.velocity[3 * i + a]!;
        if (a === 1) v += 0.5 * dt * (lift(q) + lift(by(q, 1, -1)));
        v += dt * gas.swirl * h * 0.5 * (here[a]! + swirl(by(q, a, -1))[a]!);
        const world = q.map((c, b) => origin[b]! + (c + (a === b ? 0 : 0.5)) * h) as V3;
        for (const e of emitters) if (e.push > 0) v += (e.velocity[a]! - v) * (1 - Math.exp(-e.push * dt * this.mask(e, world)));
        if (a !== 1) {
          const edge = Math.min(...[0, 2].map((b) => Math.min(q[b]!, n[b]! - q[b]!) / n[b]!));
          v += (gas.wind[a]! - v) * (1 - Math.exp(-gas.windRate * (1 - smooth(0, 0.125, edge)) * dt));
        }
        pushed[3 * i + a] = v;
      }
    });

    // Net outflow of every cell minus what it wants to give off, then the pressure that cancels it.
    const face = (q: V3, a: 0 | 1 | 2) => pushed[3 * this.at(q, faces) + a]!;
    const rhs = new Float64Array(cells);
    this.each(n, (q, i) => {
      if (this.solid(q)) return;
      rhs[i] = -h * wanted[i]!;
      for (const a of AXES) rhs[i]! += Math.min(1, this.open(by(q, a, 1), a)) * face(by(q, a, 1), a) - Math.min(1, this.open(q, a)) * face(q, a);
    });
    // The equations once: the six neighbours of every cell, -1 outside the box, and how open the face between is.
    const beside = new Int32Array(6 * cells), openness = new Float64Array(6 * cells);
    this.each(n, (q, i) => {
      for (const a of AXES) for (const side of [0, 1] as const) {
        const next = by(q, a, side ? 1 : -1), slot = 6 * i + 2 * a + side;
        openness[slot] = this.open(side ? next : q, a);
        beside[slot] = next[a] >= 0 && next[a] < n[a] ? this.at(next, n) : -1;
      }
    });
    const apply = (p: Float64Array) => {
      const out = new Float64Array(cells);
      for (let i = 0; i < cells; i++) for (let slot = 6 * i; slot < 6 * i + 6; slot++) {
        const j = beside[slot]!;
        out[i]! += openness[slot]! * (p[i]! - (j < 0 ? 0 : p[j]!));
      }
      return out;
    };
    const dot = (a: Float64Array, b: Float64Array) => a.reduce((s, v, i) => s + v * b[i]!, 0);
    const p = new Float64Array(cells);
    const r = rhs.map((v) => -v);
    let d = r.slice(), rr = dot(r, r);
    const goal = 1e-20 * rr;
    for (let k = 0; k < 2000 && rr > goal; k++) {
      const ad = apply(d), step = rr / dot(d, ad);
      for (let i = 0; i < cells; i++) { p[i]! += step * d[i]!; r[i]! -= step * ad[i]!; }
      const next = dot(r, r);
      d = d.map((v, i) => r[i]! + (next / rr) * v);
      rr = next;
    }
    this.each(faces, (q, i) => {
      for (const a of AXES) {
        if (AXES.some((b) => b !== a && q[b] === n[b])) continue; // not a face of any cell
        const w = this.open(q, a);
        const up = q[a] < n[a] ? p[this.at(q, n)]! : 0, low = q[a] > 0 ? p[this.at(by(q, a, -1), n)]! : 0;
        this.velocity[3 * i + a] = w === 0 ? 0 : pushed[3 * i + a]! - w * (up - low);
      }
    });
    // Faces past the end on another axis repeat their neighbour, for the next linear read.
    this.each(faces, (q, i) => {
      for (const a of AXES) if (AXES.some((b) => b !== a && q[b] === n[b])) {
        this.velocity[3 * i + a] = this.velocity[3 * this.at(q.map((v, b) => (b === a ? v : Math.min(v, n[b]! - 1))) as V3, faces) + a]!;
      }
    });
  }
}
