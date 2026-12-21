// A periodic scalar sample: ridges, thin quartz veins and fine grains.
export function stone(size: number) {
  const result = new Uint8Array(size * size);
  for (let i = 0; i < result.length; i++) {
    const x = 2 * Math.PI * (i % size) / size;
    const y = 2 * Math.PI * Math.floor(i / size) / size;
    let value = 0;
    for (let k = 1; k <= 40; k++) {
      const a = Math.round(0.36 * size * Math.sin(k * 37) * (k / 40));
      const b = Math.round(0.36 * size * Math.cos(k * 23) * (k / 40));
      value += Math.cos(a * x + b * y + k * 7) / Math.sqrt(k + 2);
    }
    const vein = Math.exp(-90 * Math.sin(x + 3 * y + value * 0.5) ** 2);
    result[i] = Math.round(22 + 160 * (0.5 + 0.5 * Math.tanh(value)) ** 1.6 + 70 * vein);
  }
  return result;
}
