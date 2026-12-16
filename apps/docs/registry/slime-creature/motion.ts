// Y up, one table unit = two particle diameters. Each post has an x, z and height.
export const posts = [
  [3.35, -1.65, 2.1],
  [2.65, 1.65, 0.85],
  [-4, -2.4, 2.1],
] as const;
function seed() {
  const drops = [];
  for (let i = -4; i <= 4; i++)
    for (let j = -4; j <= 4; j++)
      for (let k = -4; k <= 4; k++) {
        if (i * i + j * j + k * k <= 15)
          drops.push({ x: i * 0.5, y: 2 + j * 0.5, z: k * 0.5, vx: 0, vy: 0, vz: 0, side: 0 });
      }
  return drops;
}
export class Slime {
  drops = seed();
  x = 0;
  z = 0;
  private split = false;
  private seeking = false;
  private remainder = 0;
  reset() {
    this.drops = seed();
    this.x = this.z = this.remainder = 0;
    this.split = false;
  }
  centers() {
    const groups = Array.from({ length: this.split ? 2 : 1 }, () => ({ x: 0, y: 0, z: 0, n: 0 }));
    for (const p of this.drops) {
      const g = groups[p.side]!;
      g.x += p.x;
      g.y += p.y;
      g.z += p.z;
      g.n++;
    }
    for (const g of groups) {
      g.x /= g.n;
      g.y /= g.n;
      g.z /= g.n;
    }
    return groups;
  }
  slice() {
    if (this.split) return;
    const plane = this.centers()[0]!.x;
    for (const p of this.drops) {
      p.side = Number(p.x >= plane);
      p.vx += (p.side ? 1 : -1) * 9;
      p.vy += 2;
    }
    this.split = true;
    this.seeking = false;
  }
  advance(dt: number) {
    this.remainder += Math.min(dt, 0.05);
    while (this.remainder >= 1 / 120) {
      this.step(1 / 120);
      this.remainder -= 1 / 120;
    }
  }
  private step(h: number) {
    const groups = this.centers();
    let contact = false;
    // Reorient only after the cut impulse has dissipated. No timed trajectory.
    if (this.split && !this.seeking) {
      const energy = this.drops.reduce((sum, p) => sum + p.vx * p.vx + p.vy * p.vy + p.vz * p.vz, 0);
      this.seeking = energy / this.drops.length < 0.09;
    }
    // A bond exists only within reach. Compression is stiff, extension soft;
    // cut bonds cannot reform until the two sides approach one another again.
    for (let i = 0; i < this.drops.length; i++) {
      const a = this.drops[i]!;
      for (let j = 0; j < i; j++) {
        const b = this.drops[j]!;
        const x = b.x - a.x,
          y = b.y - a.y,
          z = b.z - a.z,
          r2 = x * x + y * y + z * z;
        if (r2 >= 0.81 || r2 < 1e-10) continue;
        const r = Math.sqrt(r2),
          speed = ((b.vx - a.vx) * x + (b.vy - a.vy) * y + (b.vz - a.vz) * z) / r;
        if (a.side !== b.side) {
          if (this.seeking && r < 0.5 && speed < 0) contact = true;
          continue;
        }
        // Witkin §4.2, eq. 1, with separate compression and tension stiffness.
        const force = (r - 0.53) * (r < 0.53 ? 780 : 25) + speed * 3;
        const impulse = (h * force * Math.min(1, (0.9 - r) * 5)) / r;
        a.vx += x * impulse;
        a.vy += y * impulse;
        a.vz += z * impulse;
        b.vx -= x * impulse;
        b.vy -= y * impulse;
        b.vz -= z * impulse;
      }
    }
    for (const p of this.drops) {
      const c = groups[p.side]!;
      const mate = groups[1 - p.side];
      const dx = mate ? (mate.x - c.x) * 0.5 : this.x - c.x,
        dz = mate ? (mate.z - c.z) * 0.5 : this.z - c.z;
      // Arrival steering: limit the desired speed, brake with drag and
      // put more of the effort into particles on the leading side.
      const pull =
        (this.split ? (this.seeking ? 0.105 : 0) : 1) *
        Math.min(12, 32 / Math.max(0.01, Math.hypot(dx, dz))) *
        (1 + 0.48 * Math.tanh((p.x - c.x) * dx + (p.z - c.z) * dz));
      p.vx += h * (dx * pull + 11 * (c.x - p.x) - 3.4 * p.vx);
      p.vz += h * (dz * pull + 11 * (c.z - p.z) - 3.4 * p.vz);
      p.vy += h * (11 * (c.y - p.y) - 14 - 1.45 * p.vy);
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
      for (const [x, z, height] of posts) {
        const dx = p.x - x,
          dz = p.z - z,
          d = Math.hypot(dx, dz);
        if (d >= 1.1 || p.y >= height + 0.24) continue;
        if (height + 0.24 - p.y < 1.1 - d) {
          p.y = height + 0.24;
          p.vy = Math.max(p.vy, 0);
          continue;
        }
        const nx = d === 0 ? 1 : dx / d,
          nz = d === 0 ? 0 : dz / d,
          v = Math.min(0, p.vx * nx + p.vz * nz);
        p.x = x + nx * 1.1;
        p.z = z + nz * 1.1;
        p.vx -= v * nx;
        p.vz -= v * nz;
      }
      if (contact) p.side = 0;
    }
    if (contact) this.split = false;
  }
}
