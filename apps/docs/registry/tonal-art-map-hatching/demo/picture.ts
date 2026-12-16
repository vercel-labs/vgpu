import { effect, sampler, texture, type Frame, type Gpu, type Target, type Surface } from 'vgpu';
import { buildTonalArtMap } from '../hatching';
import shader from './picture.wgsl';

export async function createPicture(gpu: Gpu) {
  const map = buildTonalArtMap();
  const side = map[0]!.size;
  const atlas = texture(gpu, {
    kind: '2d-array',
    size: [side, side],
    layers: 6,
    mipLevelCount: map.length,
    format: 'r8unorm',
    usage: ['texture_binding', 'copy_dst'],
  });
  try {
    map.forEach(({ size, layers }, mipLevel) =>
      layers.forEach((data, z) => {
        gpu.gpu.queue.writeTexture(
          { texture: atlas.gpu, mipLevel, origin: [0, 0, z] },
          data,
          { bytesPerRow: size },
          [size, size, 1],
        );
      }),
    );
    const tile = sampler(gpu, {
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
    });
    const picture = effect(gpu, shader, { set: { atlas, tile, view: { size: [1, 1], time: 0 } } });
    return {
      encode(frame: Frame, output: Target | Surface, time: number) {
        picture.set({ view: { size: [output.size[0], output.size[1]], time } });
        frame.pass(output, picture);
      },
      dispose() {
        picture.dispose();
        atlas.destroy();
      },
    };
  } catch (error) {
    atlas.destroy();
    throw error;
  }
}
