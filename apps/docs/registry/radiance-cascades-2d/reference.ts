// Exhaustive first-event transport. Walk every crossed cell exactly to its next
// boundary; no distance map, probes, interval merging or stochastic sampling.
export function trace(width: number, height: number, scene: readonly number[], rays = 1024) {
  const output = new Float64Array(width * height);
  for (let i = 0; i < rays; i++) {
    const angle = (i + 0.5) * 2 * Math.PI / rays;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const sx = Math.sign(dx), sy = Math.sign(dy);
    const stepX = 1 / Math.abs(dx), stepY = 1 / Math.abs(dy);
    for (let pixel = 0; pixel < output.length; pixel++) {
      let x = pixel % width, y = Math.floor(pixel / width);
      let crossX = stepX / 2, crossY = stepY / 2;
      while (x >= 0 && y >= 0 && x < width && y < height) {
        const hit = scene[y * width + x]!;
        if (hit !== 0) {
          output[pixel] = output[pixel]! + Math.max(0, hit) / rays;
          break;
        }
        if (crossX < crossY) { x += sx; crossX += stepX; }
        else { y += sy; crossY += stepY; }
      }
    }
  }
  return output;
}
