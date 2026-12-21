// Similar triangles at the two image planes; all lengths here are millimetres.
export function radius(z: number, s: number, f: number, n: number, w: number, pixels: number, limit: number) {
  const image = (distance: number) => 1 / (1 / f - 1 / (1000 * distance));
  const diameter = (f / n) * (image(s) / image(z) - 1);
  return Math.min(limit, Math.max(-limit, diameter * pixels / (2 * w)));
}

// Independent aperture rasterizer: test subpixel points against a circle or
// the polygon half-planes. No packed texels, radius ramp or reconstruction.
export function footprint(radius: number, blades: number) {
  const normals = Array.from({ length: blades }, (_, k) => {
    const angle = 2 * Math.PI * k / blades;
    return { x: Math.cos(angle), y: Math.sin(angle) };
  });
  const apothem = radius * Math.cos(Math.PI / Math.max(3, blades));
  const extent = Math.ceil(radius);
  const pixels: { x: number; y: number; mass: number }[] = [];
  let total = 0;
  for (let y = -extent; y <= extent; y++) for (let x = -extent; x <= extent; x++) {
    let mass = 0;
    for (let j = 0; j < 12; j++) for (let i = 0; i < 12; i++) {
      const u = x + (i+0.5)/12 - 0.5, v = y + (j+0.5)/12 - 0.5;
      if (blades ? normals.every(n => n.x*u + n.y*v <= apothem) : u*u + v*v <= radius*radius) mass++;
    }
    if (mass) pixels.push({ x,y,mass });
    total += mass;
  }
  return pixels.map(p => ({ ...p, mass: p.mass / total }));
}
