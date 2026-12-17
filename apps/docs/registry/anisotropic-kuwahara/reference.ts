// Independent double-precision oracle. Integrate the wedge by counting Gaussian
// samples in angular bins, not by sampling or constructing the production table.
type Triple = [number, number, number];
const channels = [0, 1, 2];
export function structureTensor(dx: Triple, dy: Triple): Triple {
  const dot = (a: Triple, b: Triple) => a.reduce((sum, v, i) => sum + v * b[i]!, 0);
  return [dot(dx, dx), dot(dx, dy), dot(dy, dy)];
}

export function structureTensorOrientation([e, f, g]: Triple): Triple {
  if (e === g && f === 0) return [1, 0, 0];
  const angle = Math.atan2(2 * f, e - g) / 2;
  return [-Math.sin(angle), Math.cos(angle), Math.hypot(e - g, 2 * f) / (e + g)];
}

export function kuwaharaSectorWeight(x: number, y: number, n: number) {
  const weights = Array<number>(n).fill(0);
  for (let i = -32; i < 32; i++) {
    for (let j = -32; j < 32; j++) {
      const u = (i + 0.5) / 8;
      const v = (j + 0.5) / 8;
      const angle = Math.atan2(y + v / 6, x + u / 6);
      const sector = (Math.round(angle * n / (2 * Math.PI)) + n) % n;
      weights[sector]! += Math.exp(-(u * u + v * v) / 2);
    }
  }
  return weights.map(w => w * Math.exp(-2 * (x * x + y * y)));
}

export function reference(data: Uint8Array, width: number, x: number, y: number, radius: number, n: number) {
  const height = data.length / (4 * width);
  function pixel(i: number, j: number): Triple {
    const p = Math.min(width - 1, Math.max(0, i)) + width * Math.min(height - 1, Math.max(0, j));
    return [data[p * 4]!, data[p * 4 + 1]!, data[p * 4 + 2]!];
  }
  const tensor: Triple = [0, 0, 0];
  for (let i = -6; i <= 6; i++) {
    for (let j = -6; j <= 6; j++) {
      const px = Math.min(width - 1, Math.max(0, x + i));
      const py = Math.min(height - 1, Math.max(0, y + j));
      const dx: Triple = [0, 0, 0];
      const dy: Triple = [0, 0, 0];
      for (let k = -1; k <= 1; k++) {
        for (const c of channels) {
          dx[c]! += (2 - Math.abs(k)) * (pixel(px + 1, py + k)[c]! - pixel(px - 1, py + k)[c]!);
          dy[c]! += (2 - Math.abs(k)) * (pixel(px + k, py + 1)[c]! - pixel(px + k, py - 1)[c]!);
        }
      }
      const local = structureTensor(dx, dy);
      for (const c of channels) tensor[c]! += local[c]! * Math.exp(-(i * i + j * j) / 8);
    }
  }
  const [tx, ty, a] = structureTensorOrientation(tensor);
  const samples: { rgb: Triple; w: number[] }[] = [];
  for (let i = -2 * radius; i <= 2 * radius; i++) {
    for (let j = -2 * radius; j <= 2 * radius; j++) {
      const u = (i * tx + j * ty) / (radius * (1 + a));
      const v = (j * tx - i * ty) * (1 + a) / radius;
      if (Math.hypot(u, v) <= 1) samples.push({ rgb: pixel(x + i, y + j), w: kuwaharaSectorWeight(u, v, n) });
    }
  }
  const result = [0, 0, 0];
  let norm = 0;
  for (let s = 0; s < n; s++) {
    const mass = samples.reduce((sum, p) => sum + p.w[s]!, 0);
    const mean = channels.map(c => samples.reduce((sum, p) => sum + p.rgb[c]! * p.w[s]!, 0) / mass);
    let variance = 0;
    for (const p of samples) {
      for (const c of channels) variance += p.w[s]! * (p.rgb[c]! - mean[c]!) ** 2 / mass;
    }
    const confidence = 1 / (1 + variance ** 4);
    norm += confidence;
    for (const c of channels) result[c]! += confidence * mean[c]!;
  }
  return result.map(v => v / norm);
}
