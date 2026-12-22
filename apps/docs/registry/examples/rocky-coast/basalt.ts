import type { Gpu } from 'vgpu';
import { simplexNoise4Cpu } from '../../simplex-noise/simplex-noise';
import { createHistogramPreservingTiling } from '../../histogram-preserving-tiling/histogram-preserving-tiling';

// A torus keeps the height sample seamless. Broad fracture grooves, chipped
// margins, grains and pits are transported together through the inverse table.
export function basalt(gpu: Gpu) {
  const size = 256;
  const heights = new Uint8Array(size ** 2);
  for (let i = 0; i < heights.length; i++) {
    const u = 2 * Math.PI * (i % size) / size;
    const v = 2 * Math.PI * Math.floor(i / size) / size;
    const noise = (s: number) => simplexNoise4Cpu([s * Math.sin(u), s * Math.cos(u), 1.7 * s * Math.sin(v), 1.7 * s * Math.cos(v)], 41);
    const grain = noise(16);
    const vein = Math.abs(noise(0.63) + 0.18 * noise(3.6) + 0.055 * grain);
    const crack = Math.exp(-18 * vein);
    const h = 0.48 + 0.21 * Math.min(1, vein * 2) - 0.4 * crack + 0.17 * noise(5) + 0.14 * grain + 0.09 * noise(29);
    heights[i] = Math.round(Math.max(0, Math.min(1, h)) * 255);
  }
  return createHistogramPreservingTiling(gpu, heights, size, size);
}
