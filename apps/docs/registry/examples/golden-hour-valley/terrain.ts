import { simplexNoise2Cpu as noise } from '../../simplex-noise/simplex-noise';

// Metres, y up, down-valley toward -z. Alternate spurs project into the valley;
// make the smaller gullies follow the slope rather than stacking isotropic noise.
function elevation(x: number, d: number) {
  const bend = 195 * Math.sin(d / 540) - 290 * Math.sin(d / 1300);
  const across = x - bend;
  const slope = Math.abs(across);
  const distanceScale = 1 + d / 3400;
  const u = slope / (1600 * distanceScale),
    v = (d + 0.38 * slope) / 1600;
  const spur = 0.5 + 0.5 * Math.cos(v * 6.3 + Math.sign(across) * 1.63 + noise([u, v], 22));
  const width = 180 + 230 * (1 - spur);
  const flank = 1 - Math.exp(-Math.max(0, slope - width) / (540 * distanceScale));
  let ridge = 0;
  for (let j = 0; j < 6; j++) {
    const k = 2 ** j;
    ridge += (0.42 - Math.abs(noise([u * k, v * k * 1.42], 19 + j))) / k;
  }
  const near = flank * (215 + 325 * spur + 118 * ridge) * Math.sqrt(distanceScale);
  const far = Math.max(0, Math.min(1, (d - 3900) / 9400));
  const range = far * (855 + 455 * noise([x / 4700, d / 5200], 61) + 225 * ridge);
  return 66 + near + Math.max(0, range) + 23 * noise([x / 635, d / 940], 28);
}

export function terrain(cols = 448, rows = 432) {
  const stride = cols + 1;
  const vertices = new Float32Array(stride * (rows + 1) * 6);
  const indices = new Uint32Array(cols * rows * 6);
  let cursor = 0;
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    const d = -180 + 2700 * t + 16500 * t ** 3;
    for (let i = 0; i <= cols; i++) {
      const x = ((2 * i) / cols - 1) * (1300 + 1.25 * d);
      const a = j * stride + i;
      vertices.set([x, elevation(x, d), -d], a * 6);
      if (i && j) {
        indices.set([a - stride - 1, a - stride, a, a - stride - 1, a, a - 1], cursor);
        cursor += 6;
      }
    }
  }
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++) {
      const a = (j * stride + i) * 6;
      const left = i ? a - 6 : a,
        right = i < cols ? a + 6 : a;
      const front = j ? a - stride * 6 : a,
        back = j < rows ? a + stride * 6 : a;
      const dx = (vertices[right + 1]! - vertices[left + 1]!) / (vertices[right]! - vertices[left]!);
      const dz =
        (vertices[back + 1]! - vertices[front + 1]! - dx * (vertices[back]! - vertices[front]!)) /
        (vertices[back + 2]! - vertices[front + 2]!);
      const scale = 1 / Math.hypot(dx, 1, dz);
      vertices.set([-dx * scale, scale, -dz * scale], a + 3);
    }
  return { vertices, indices };
}
