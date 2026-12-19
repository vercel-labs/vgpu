import { Drive } from './drive';
// Y up, one table unit = two particle diameters. Each post has an x, z, height and radius.
export const posts = [
  [2.6, 0, 3.35, 0.53],
  [-3.45, 0.25, 0.85, 0.86],
  [-4.8, -2.6, 2.1, 0.86],
] as const;
function seed() {
  const drops = [];
  for (let i = -4; i <= 4; i++)
    for (let j = -4; j <= 4; j++)
      for (let k = -4; k <= 4; k++) {
        if (i * i + j * j + k * k <= 15)
          drops.push({ x: i * 0.5, y: 2 + j * 0.5, z: k * 0.5, vx: 0, vy: 0, vz: 0 });
      }
  return drops;
}
function supported(p: { x: number; y: number; z: number }) {
  if (p.y <= 0.265) return true;
  return posts.some(
    ([x, z, h, r]) => Math.abs(p.y - h - 0.24) < 0.025 && (p.x - x) ** 2 + (p.z - z) ** 2 < (r + 0.24) ** 2,
  );
}
export class Slime {
  drive = new Drive();
  drops = seed();
  x = 0;
  z = 0;
  // 0 = free, 1 = spring, 2 = separated by a fresh cut.
  // Only the lower triangle is used: i * count + j for j < i.
  readonly bonds = new Uint8Array(this.drops.length ** 2);
  private roots = new Int32Array(this.drops.length);
  private remainder = 0;
  private recoiling = false;
  constructor() {
    this.connect(0);
  }
  reset() {
    this.drive = new Drive();
    this.drops = seed();
    this.bonds.fill(0);
    this.x = this.z = this.remainder = 0;
    this.recoiling = false;
    this.connect(0);
  }
  component(i: number): number {
    while (this.roots[i] !== i) {
      this.roots[i] = this.roots[this.roots[i]!]!;
      i = this.roots[i]!;
    }
    return i;
  }
  centers() {
    const groups = new Map<number, { x: number; y: number; z: number; n: number; id: number }>();
    for (const [i, p] of this.drops.entries()) {
      const id = this.component(i);
      let g = groups.get(id);
      if (!g) {
        g = { x: 0, y: 0, z: 0, n: 0, id };
        groups.set(id, g);
      }
      g.x += p.x;
      g.y += p.y;
      g.z += p.z;
      g.n++;
    }
    for (const g of groups.values()) {
      g.x /= g.n;
      g.y /= g.n;
      g.z /= g.n;
    }
    return [...groups.values()].sort((a, b) => b.n - a.n);
  }
  creatures(groups = this.centers()) {
    return groups.filter((g) => g.n >= this.drops.length / 4).slice(0, 2);
  }
  slice(from?: readonly [number, number], to?: readonly [number, number]) {
    const groups = this.creatures();
    if (groups.length !== 1) return;
    const c = groups[0]!;
    const [x, z] = from ?? [c.x, -10],
      [endX, endZ] = to ?? [c.x, 10];
    const dx = endX - x,
      dz = endZ - z;
    const distance = this.drops.map((p) => (p.x - x) * dz - (p.z - z) * dx);
    // Intersect each nearby pair with the finite stroke, not the infinite
    // plane. Mark free pairs in reach too so they cannot bridge a fresh cut.
    let severed = false;
    for (let i = 0; i < this.drops.length; i++)
      for (let j = 0; j < i; j++) {
        const negativeA = distance[i]! < 0;
        const negativeB = distance[j]! < 0;
        if (negativeA === negativeB) continue;
        const a = this.drops[i]!,
          b = this.drops[j]!;
        const t = distance[i]! / (distance[i]! - distance[j]!);
        const along = (a.x - x + t * (b.x - a.x)) * dx + (a.z - z + t * (b.z - a.z)) * dz;
        if (along < 0 || along > dx * dx + dz * dz) continue;
        const k = i * this.drops.length + j;
        if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2 >= 1) continue;
        if (this.bonds[k] === 1) severed = true;
        this.bonds[k] = 2;
      }
    if (severed) {
      this.connect(0);
      this.recoiling = this.creatures().length > 1;
      if (this.recoiling) {
        this.cutRoots = Int32Array.from(this.drops, (_, i) => this.component(i));
        this.drive.startled();
      }
    }
  }
  advance(dt: number, beforeStep?: () => void) {
    this.remainder += Math.min(dt, 0.05);
    while (this.remainder >= 1 / 120) {
      beforeStep?.();
      this.step(1 / 120);
      this.remainder -= 1 / 120;
    }
  }
  private degree = new Uint16Array(this.drops.length);
  private links: number[] = [];
  private cutRoots?: Int32Array;
  private connect(h: number) {
    this.links.length = 0;
    this.degree.fill(0);
    // Join only on proximity. Stretched bonds persist past the capture radius;
    // a fresh cut stays open until its endpoints move apart or close again.
    for (let i = 0; i < this.roots.length; i++) this.roots[i] = i;
    for (let i = 0; i < this.drops.length; i++) {
      const a = this.drops[i]!;
      for (let j = 0; j < i; j++) {
        const b = this.drops[j]!;
        const x = b.x - a.x,
          y = b.y - a.y,
          z = b.z - a.z,
          r2 = x * x + y * y + z * z;
        const k = i * this.drops.length + j;
        if (r2 >= 0.5) {
          this.bonds[k] = 0;
          continue;
        }
        if (r2 < 1e-10) continue;
        const r = Math.sqrt(r2),
          speed = ((b.vx - a.vx) * x + (b.vy - a.vy) * y + (b.vz - a.vz) * z) / r;
        if (this.bonds[k] === 2 && !this.recoiling && speed < 0 && h > 0) this.bonds[k] = 0;
        if (!this.bonds[k] && r < 0.6 && (!this.recoiling || this.cutRoots?.[i] === this.cutRoots?.[j]))
          this.bonds[k] = 1;
        const joined = this.bonds[k] === 1;
        if (joined) {
          this.roots[this.component(i)] = this.component(j);
          this.links.push(i, j);
          this.degree[i] = this.degree[i]! + 1;
          this.degree[j] = this.degree[j]! + 1;
        }
        if (!h || (!joined && r >= 0.53)) continue;
        // Witkin §4.2, eq. 1, with separate compression and tension stiffness.
        const force = (r - this.drive.rest) * (r < this.drive.rest ? 1150 : 165) + speed * 4;
        const impulse = (h * force * Math.min(1, (1 - r) * 4)) / r;
        a.vx += x * impulse;
        a.vy += y * impulse;
        a.vz += z * impulse;
        b.vx -= x * impulse;
        b.vy -= y * impulse;
        b.vz -= z * impulse;
      }
    }
  }
  private step(h: number) {
    this.connect(h);
    const groups = this.centers();
    const active = this.creatures(groups);
    const [first, second] = active;
    const byId = new Map(
      active.map((g) => [g.id, { ...g, xx: 0, xz: 0, zz: 0, vx: 0, vz: 0, vy: 0, feet: 0 }]),
    );
    // Horizontal stress from each live component's second moments. Penalize
    // excess spread on the long axis and expand along the short axis. No
    // prescribed particle destinations or forces between disconnected pieces.
    for (const [i, p] of this.drops.entries()) {
      const g = byId.get(this.component(i));
      if (!g) continue;
      const x = p.x - g.x,
        z = p.z - g.z;
      if (supported(p)) g.feet++;
      g.vy += p.vy / g.n;
      g.vx += p.vx / g.n;
      g.vz += p.vz / g.n;
      g.xx += x * x;
      g.zz += z * z;
      g.xz += x * z;
    }
    if (first) {
      const lead = byId.get(first.id)!;
      this.drive.step(
        h,
        this.x - first.x,
        this.z - first.z,
        lead.vx,
        lead.vz,
        !!second,
        Math.max(...[...byId.values()].map((g) => g.feet / g.n)),
        lead.vy,
      );
    }
    for (const g of byId.values()) {
      // For equal density the squared radius scales with mass^(2/3).
      // 1.04 is the relaxed full-body horizontal variance in table units².
      const rest = 1.04 * (g.n / this.drops.length) ** (2 / 3);
      const k = (0.6 + 10.4 / (1 + g.vx * g.vx + g.vz * g.vz)) / (g.n * rest);
      g.xx = (g.xx - g.n * rest) * k;
      g.zz = (g.zz - g.n * rest) * k;
      g.xz *= k;
    }
    // Flee until the two bodies clear one another, then use slower arrival.
    if (this.recoiling && (!second || Math.hypot(first!.x - second.x, first!.z - second.z) > 4.6)) {
      this.recoiling = false;
      if (second) this.drive.separated();
    }
    for (const [i, p] of this.drops.entries()) {
      const c = byId.get(this.component(i));
      if (c) {
        const mate = c.id === first!.id ? second : first;
        const dx = mate ? mate.x - c.x : this.x - c.x,
          dz = mate ? mate.z - c.z : this.z - c.z;
        const x = p.x - c.x,
          z = p.z - c.z;
        const tension = 5 * this.drive.squeeze;
        p.vx += h * (-c.xx * x - c.xz * z + tension * x);
        p.vz += h * (-c.xz * x - c.zz * z + tension * z);
        p.vy -= h * this.drive.squeeze * 32 * (p.y - c.y);
        // Tangential and normal reactions only at the table or a peg top.
        if (supported(p)) {
          const dist = Math.max(0.01, Math.hypot(dx, dz));
          const sign = mate && this.recoiling ? -1 : 1;
          const weight = Math.min(5, c.n / c.feet);
          if (this.drive.phase === 'push') {
            const speed = mate
              ? this.recoiling
                ? 4.1
                : Math.min(3.4, dist * 0.52)
              : Math.min(5.9, dist * 1.52);
            const strength = weight * Math.min(1, this.degree[i]! / 9);
            const blocked = posts.some(([px, pz, height, r]) => {
              const ahead = ((px - c.x) * dx + (pz - c.z) * dz) / dist;
              const side = Math.abs((px - c.x) * dz - (pz - c.z) * dx) / dist;
              return height > 2.5 && ahead > -0.3 && ahead < 3.1 && side < r + 0.65;
            });
            // Splay only on a collision course with a peg too tall to vault.
            // The feet supply the impulse; bonds still have to stretch and tear.
            const across = (z * dx - x * dz) / dist;
            const fan = mate || !blocked ? 0 : 8 * Math.tanh(across * 3);
            p.vx -= (strength * fan * dz) / dist;
            p.vz += (strength * fan * dx) / dist;
            p.vx += strength * ((sign * speed * dx) / dist - c.vx);
            p.vz += strength * ((sign * speed * dz) / dist - c.vz);
            p.vy += Math.min(strength, p.y > 0.3 ? 1.35 : 5) * ((mate ? 4.2 : 5.1) - c.vy);
          } else {
            const retreat = this.drive.phase === 'load' && !this.recoiling ? -sign * 0.9 : 0;
            const scoot = this.drive.phase === 'idle' && !mate && dist < 0.74 ? dist * 3 : 0;
            const friction = Math.min(0.55, h * weight * 8);
            p.vx += friction * (((retreat + scoot) * dx) / dist - p.vx);
            p.vz += friction * (((retreat + scoot) * dz) / dist - p.vz);
          }
        }
      }
    }
    // Short-range viscous impulses distribute the table reaction through
    // live bonds. Each pair conserves momentum, including in free flight.
    for (let pass = 0; pass < (this.drive.phase === 'push' ? 5 : 1); pass++) {
      const fraction = this.drive.phase === 'push' ? 0.1 : 0.003;
      for (let j = 0; j < this.links.length; j += 2) {
        const a = this.drops[this.links[j]!]!,
          b = this.drops[this.links[j + 1]!]!;
        const x = (b.vx - a.vx) * fraction,
          y = (b.vy - a.vy) * fraction,
          z = (b.vz - a.vz) * fraction;
        a.vx += x;
        a.vy += y;
        a.vz += z;
        b.vx -= x;
        b.vy -= y;
        b.vz -= z;
      }
    }
    for (const [index, p] of this.drops.entries()) {
      // Detached drops lose energy only on contact, never to pointer steering.
      if (supported(p) && !byId.has(this.component(index))) {
        p.vx *= 0.87;
        p.vz *= 0.87;
      }
      p.vy -= h * 13;
      p.x += h * p.vx;
      p.z += h * p.vz;
      p.y += h * p.vy;
      if (p.y < 0.24) {
        p.y = 0.24;
        p.vy = Math.max(0, -0.12 * p.vy);
      }
      if (Math.abs(p.x) > 9.3) {
        p.x = Math.sign(p.x) * 9.3;
        p.vx = 0;
      }
      if (Math.abs(p.z) > 7.0) {
        p.z = Math.sign(p.z) * 7.0;
        p.vz = 0;
      }
      for (const [x, z, height, r] of posts) {
        const dx = p.x - x,
          dz = p.z - z,
          d = Math.hypot(dx, dz);
        if (d >= r + 0.24 || p.y >= height + 0.24) continue;
        if (height + 0.24 - p.y < r + 0.24 - d) {
          p.y = height + 0.24;
          p.vy = Math.max(p.vy, 0);
          continue;
        }
        const nx = d === 0 ? 1 : dx / d,
          nz = d === 0 ? 0 : dz / d,
          v = Math.min(0, p.vx * nx + p.vz * nz);
        p.x = x + nx * (r + 0.24);
        p.z = z + nz * (r + 0.24);
        p.vx -= v * nx;
        p.vz -= v * nz;
      }
    }
  }
}
