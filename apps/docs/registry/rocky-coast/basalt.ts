import { texture, type Gpu } from 'vgpu';
import { simplexNoise4Cpu } from '../simplex-noise/simplex-noise';
import { tilingPrepare } from '../histogram-preserving-tiling/histogram-preserving-tiling';

// Embedding each axis on a circle keeps the generated sample seamless in both directions.
export function basalt(gpu: Gpu) {
  const size = 128;
  const heights = new Uint8Array(size ** 2);
  for (let i = 0; i < heights.length; i++) {
    const u = 2 * Math.PI * (i % size) / size;
    const v = 2 * Math.PI * Math.floor(i / size) / size;
    const noise = (s: number) => simplexNoise4Cpu([s * Math.sin(u), s * Math.cos(u), 2 * s * Math.sin(v), 2 * s * Math.cos(v)], 41);
    const seam = Math.abs(noise(1.3) + 0.22 * noise(4));
    const h = 0.48 + 0.22 * seam - 0.32 * Math.exp(-18 * seam) + 0.15 * noise(7) + 0.09 * noise(15);
    heights[i] = Math.round(Math.max(0, Math.min(1, h)) * 255);
  }
  const { gaussian, inverse } = tilingPrepare(heights, size, size);
  function upload(data: Uint8Array<ArrayBuffer>, width: number) {
    const height = data.length / width;
    const image = texture(gpu, { kind: '2d', size: [width, height], format: 'r8unorm', usage: ['texture_binding','copy_dst'] });
    gpu.gpu.queue.writeTexture({ texture: image.gpu }, data, { bytesPerRow: width }, [width, height]);
    return image;
  }
  return { gaussian: upload(gaussian, size), inverse: upload(inverse, 256) };
}
