import { texture, sampler, type Gpu } from 'vgpu';

export function msdfAtlasTexture(gpu: Gpu, data: { atlas: { width: number; height: number }; rgba: string }) {
  const { width, height } = data.atlas;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1)
    throw new RangeError('atlas dimensions must be positive integers');
  const bytes = Uint8Array.from(atob(data.rgba), (c) => c.charCodeAt(0));
  if (bytes.length !== width * height * 4) throw new RangeError('rgba must contain four bytes per texel');
  const atlas = texture(gpu, {
    kind: '2d',
    format: 'rgba8unorm',
    size: [width, height],
    usage: ['texture_binding', 'copy_dst'],
  });
  gpu.gpu.queue.writeTexture({ texture: atlas.gpu }, bytes, { bytesPerRow: 4 * width }, [width, height, 1]);
  return { atlas, linearSampler: sampler(gpu, { minFilter: 'linear', magFilter: 'linear' }) };
}
