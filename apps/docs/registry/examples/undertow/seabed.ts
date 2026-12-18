// A fixed reef, in metres. Reuse the animal's vertex stream: finishes 8–12 are rigid.
export function seabed() {
  let seed = 3721;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const vertices: number[] = [],
    indices: number[] = [];
  const tau = 2 * Math.PI;
  function vertex(x: number, y: number, z: number, finish: number, nx: number, ny: number, nz: number) {
    const length = Math.hypot(nx, ny, nz);
    vertices.push(x, y, z, finish, nx / length, ny / length, nz / length, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  }
  function strip(n: number) {
    const start = vertices.length / 16 - n;
    for (let i = 0; i < n; i++) {
      const a = start + i,
        b = start + ((i + 1) % n);
      indices.push(a - n, b - n, b, a - n, b, a);
    }
  }
  function stone(x: number, y: number, z: number, rx: number, ry: number, rz: number, material = 9, n = 14) {
    const phase = random() * tau;
    for (let j = 0; j <= 9; j++) {
      const lat = (j / 9 - 0.5) * 3.136;
      for (let i = 0; i < n; i++) {
        const a = (tau * i) / n;
        const u = Math.cos(a) * Math.cos(lat),
          v = Math.sin(lat),
          w = Math.sin(a) * Math.cos(lat);
        const wave =
          1 +
          0.09 * Math.sin(3 * a + phase + lat) * Math.cos(lat) +
          0.042 * Math.cos(5 * a - lat * 2 + phase) * Math.cos(lat);
        vertex(
          x + rx * u * wave,
          y + ry * (v + 0.1 * u * w + 0.045 * Math.cos(8 * u + phase) * Math.cos(lat)),
          z + rz * w * wave,
          material,
          u / rx,
          v / ry,
          w / rz,
        );
      }
      if (j) strip(n);
    }
  }
  // Rippled sand, with a broad low shelf for the arms.
  const n = 86;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const x = (i / n - 0.5) * 38,
        z = (j / n - 0.5) * 38;
      vertex(
        x,
        -0.24 + 0.072 * Math.sin(x * 1.7 + z) * Math.cos(z * 0.94),
        z,
        8,
        -0.11 * Math.cos(x * 1.7 + z) * Math.cos(z * 0.94),
        1,
        -0.07 * Math.cos(x * 1.7 + z),
      );
      if (i && j) {
        const a = j * (n + 1) + i;
        indices.push(a - n - 2, a - 1, a, a - n - 2, a, a - n - 1);
      }
    }
  stone(0, -0.13, 0.03, 1.27, 0.74, 1.04, 9, 30);
  stone(-1.11, -0.16, 0.48, 0.74, 0.39, 0.72);
  stone(0.91, -0.13, 0.33, 0.82, 0.37, 0.8);
  for (let i = 0; i < 130; i++) {
    const a = random() * tau,
      r = 1.4 + random() * 6,
      s = 0.035 + 0.14 * random() ** 3;
    stone(r * Math.cos(a), -0.19, r * Math.sin(a), s * 1.35, s, s * 0.94, i % 4 ? 9 : 10, 8);
  }
  for (let i = 0; i < 36; i++) {
    const a = (tau * i) / 36,
      r = 4.7 + random() * 5,
      h = 0.56 + random() ** 2 * 2.25;
    stone(Math.cos(a) * r, -0.75, Math.sin(a) * r, 1.2 + random() * 1.5, h, 1.26, 9, 14);
  }
  // Curved sea ribbons around the edges, away from the sightline.
  for (let i = 0; i < 40; i++) {
    const x = (i % 2 ? 1 : -1) * (2.88 + random() * 3.6),
      z = 2.6 - random() * 8;
    for (let j = 0; j < 10; j++) {
      const dx = random() - 0.5,
        h = (0.32 + random() * 1.29) * (z > 0 ? 0.55 : 1),
        phase = random() * tau;
      for (let k = 0; k <= 8; k++) {
        const t = k / 8,
          cx = x + dx * (0.46 + 1.32 * t) + 0.15 * Math.sin(phase + t * 4) * t;
        const w = 0.014 + 0.065 * Math.sin(Math.PI * t),
          y = -0.28 + h * t;
        for (const s of [-1, 1])
          vertex(cx + s * w, y, z + 0.32 * Math.sin(phase) + t * dx, j % 3 ? 11 : 12, s * 0.58, 0.38, 1);
        if (k) {
          const a = vertices.length / 16 - 1;
          indices.push(a - 3, a - 2, a, a - 3, a, a - 1);
        }
      }
    }
  }
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
}
