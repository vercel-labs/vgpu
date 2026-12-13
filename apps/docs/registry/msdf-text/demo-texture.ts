import { texture, sampler, type Gpu } from 'vgpu';
import data from './atlas.json';
export function createAtlas(gpu: Gpu) {
  const { width, height } = data.atlas;
  const atlas = texture(gpu, {
    kind: '2d',
    format: 'rgba8unorm',
    size: [width, height],
    usage: ['texture_binding', 'copy_dst'],
  });
  gpu.gpu.queue.writeTexture(
    { texture: atlas.gpu },
    Uint8Array.from(atob(data.rgba), (c) => c.charCodeAt(0)),
    { bytesPerRow: 4 * width },
    [width, height, 1],
  );
  return { atlas, linearSampler: sampler(gpu, { minFilter: 'linear', magFilter: 'linear' }) };
}
