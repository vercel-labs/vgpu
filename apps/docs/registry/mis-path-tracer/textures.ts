import { compute, frame, texture, type Gpu, type Texture } from 'vgpu';
import shrinkShader from './passes/shrink.wgsl';

/** An array of square maps for createMisInstancedPathTracer, with room for every smaller level. */
export function createMisTextures(gpu: Gpu, { size, layers, label }: { size: number; layers: number; label?: string }) {
  if (!Number.isInteger(size) || size < 1 || (size & (size - 1)) !== 0)
    throw new RangeError('mis-path-tracer: a map size must be a power of two');
  return texture(gpu, {
    kind: '2d-array',
    size: [size, size],
    layers,
    format: 'rgba8unorm',
    mipLevelCount: Math.log2(size) + 1,
    usage: ['texture_binding', 'storage_binding', 'copy_dst', 'render_attachment'],
    label,
  });
}

/**
 * Fill the smaller levels after writing level zero of every layer. Set `color` for maps that hold
 * sRGB-encoded colors, so they are averaged as light.
 */
export function fillMisTextures(gpu: Gpu, map: Texture, { color }: { color: boolean }) {
  const kernel = compute(gpu, shrinkShader, { label: 'mis-shrink' });
  for (let level = 1; level < map.mipLevelCount; level++) {
    const view = (baseMipLevel: number) => map.createView({ dimension: '2d-array', baseMipLevel, mipLevelCount: 1 });
    kernel.set({ above: view(level - 1), below: view(level), shrink: { encoded: Number(color) } });
    const groups = Math.ceil(Math.max(1, map.size[0] >> level) / 8);
    frame(gpu, (f) => f.computePass({ label: 'mis-shrink' }, (pass) => pass.dispatch(kernel, groups, groups, map.layers)));
  }
  kernel.dispose();
}
