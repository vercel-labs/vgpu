// Double-precision oracle. Pixels are row-major RGBA; integer coordinates name centres.
export function resolve(width: number, image: number[], motion: number[], previous: number[], weight: number) {
  const height = image.length / (4 * width);
  const result = image.slice();
  const index = (x: number, y: number) => 4 * (y * width + x);
  function transform(data: number[], i: number) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    return [(r + g * 2 + b) / 4, (r - b) / 2, (2 * g - r - b) / 4];
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = index(x, y);
      const u = x + motion[i]!;
      const v = y + motion[i + 1]!;
      if (motion[i + 2]! < 0.5 || u < 0 || v < 0 || u > width - 1 || v > height - 1) continue;
      const box: number[][] = [];
      for (let row = Math.max(y - 1, 0); row <= Math.min(y + 1, height - 1); row++) {
        for (let col = Math.max(x - 1, 0); col <= Math.min(x + 1, width - 1); col++) {
          box.push(transform(image, index(col, row)));
        }
      }
      // The colour transform is linear: interpolate transformed corners directly.
      const history = [0, 1, 2].map(c => {
        let sum = 0;
        for (let row = Math.floor(v); row <= Math.ceil(v); row++) {
          for (let col = Math.floor(u); col <= Math.ceil(u); col++) {
            sum += transform(previous, index(col, row))[c]! * (1 - Math.abs(u - col)) * (1 - Math.abs(v - row));
          }
        }
        const values = box.map(sample => sample[c]!);
        return Math.min(Math.max(...values), Math.max(Math.min(...values), sum));
      });
      const l = history[0]!;
      const o = history[1]!;
      const g = history[2]!;
      [l + o - g, l + g, l - o - g].forEach((channel, c) => {
        result[i + c] = Math.min(1, Math.max(0, (1 - weight) * image[i + c]! + weight * channel));
      });
    }
  }
  return result;
}
