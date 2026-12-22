import { texture, type Gpu } from 'vgpu';

/** Untreated sample, for the first two comparison panels only. */
export function originalMap(gpu: Gpu, bytes: Uint8Array<ArrayBuffer>, size: number) {
  const image = texture(gpu, { kind: '2d', size: [size, size], format: 'r8unorm', usage: ['texture_binding', 'copy_dst'] });
  gpu.gpu.queue.writeTexture({ texture: image.gpu }, bytes, { bytesPerRow: size }, [size, size]);
  return image;
}
