import { pcgHash, pcgHashToUnit } from "../pcg-hash/pcg-hash.wgsl";

// Each stable id starts fading in the first seven eighths of the interval.
// Reserve the final eighth so even the last fade finishes before far.
export fn stochasticDensityKeep(id: u32, d: f32, near: f32, far: f32) -> f32 {
  if (d <= near) { return 1.0; }
  if (d >= far) { return 0.0; }
  let start = 7.0 * pcgHashToUnit(pcgHash(id));
  let progress = (d - near) / (far - near);
  return 1.0 - smoothstep(0.0, 1.0, 8.0 * progress - start);
}
