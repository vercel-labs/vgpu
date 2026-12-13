import { sampler, texture, type Gpu } from 'vgpu';
import { tilingPrepare } from '../histogram-preserving-tiling';

export function maps(gpu: Gpu, bytes: Uint8Array, size: number) {
  const prepared = tilingPrepare(bytes, size, size);
  function upload(data: Uint8Array<ArrayBuffer>, width: number) {
    const height = data.length / width;
    const map = texture(gpu, { kind: '2d', size: [width, height], format: 'r8unorm', usage: ['texture_binding', 'copy_dst'] });
    gpu.gpu.queue.writeTexture({ texture: map.gpu }, data, { bytesPerRow: width }, [width, height, 1]);
    return map;
  }
  return {
    gaussian: upload(prepared.gaussian, size),
    inverse: upload(prepared.inverse, 256),
    repeatLinear: sampler(gpu, { addressModeU: 'repeat', addressModeV: 'repeat', minFilter: 'linear', magFilter: 'linear' }),
  };
}
