// Similar triangles at the two image planes; all lengths here are millimetres.
export function radius(z: number, s: number, f: number, n: number, w: number, pixels: number, limit: number) {
  const image = (distance: number) => 1 / (1 / f - 1 / (1000 * distance));
  const diameter = (f / n) * (image(s) / image(z) - 1);
  return Math.min(limit, Math.max(-limit, diameter * pixels / (2 * w)));
}

// Independent forward scatter: each source pixel deposits a fraction of its energy
// on the half-grid receivers. For this reference the impulse is away from edges.
export function scatter(x: number, y: number, r: number, blades: number) {
  const area = blades ? blades * Math.sin(2 * Math.PI / blades) / 2 : Math.PI;
  function deposit(i: number, j: number) {
    const dx = 2 * (i - Math.floor(x / 2));
    const dy = 2 * (j - Math.floor(y / 2));
    let d = Math.hypot(dx, dy);
    if (blades) {
      d = 0;
      for (let k = 0; k < blades; k++) {
        const a = 2 * Math.PI * k / blades;
        d = Math.max(d, (dx * Math.cos(a) + dy * Math.sin(a)) / Math.cos(Math.PI / blades));
      }
    }
    return Math.min(1, Math.max(0, (r + 1 - d) / 2)) / Math.max(4, area * r * r);
  }
  return (u: number, v: number) => {
    const a = (u - 0.5) / 2, b = (v - 0.5) / 2;
    const i = Math.floor(a), j = Math.floor(b);
    const row = (k: number) => deposit(i, k) * (i + 1 - a) + deposit(i + 1, k) * (a - i);
    return row(j) * (j + 1 - b) + row(j + 1) * (b - j);
  };
}
