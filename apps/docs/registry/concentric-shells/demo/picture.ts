import { draw, geometry, target, type Frame, type Target, type Surface, type Gpu } from 'vgpu';
import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import { createConcentricShells } from '../concentric-shells';
import shader from './bee.wgsl';
import garden from './garden.wgsl';
import model from './bee.json';

const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const initialTurn = -52;
export async function createPicture(
  gpu: Gpu,
  output: Target | Surface,
  controls = { layers: 32, turn: initialTurn, motion: true }
) {
  const coat = await createConcentricShells(gpu);
  const scene = target(gpu, { size: output.size, format: 'rgba16float', depth: true });
  const mesh = geometry(gpu, {
    indices: new Uint16Array(bytes(model.indices).buffer),
    buffers: [
      { data: bytes(model.vertices), attributes: { point: 'sint16x4', shade: 'snorm8x4', coords: 'snorm16x2' } },
    ],
  });
  const options = {
    shader,
    entry: { fragment: 'fs_main' },
    geometry: mesh,
    set: { strands: coat.volume, linearSampler: coat.sampler },
  };
  const background = draw(gpu, { shader: garden, depth: false, vertices: 3 });
  const solid = draw(gpu, { ...options, depth: { compare: 'less' } });
  const transparent = { ...options, depth: { compare: 'less' as const, write: false }, blend: 'alpha' as const };
  const fur = draw(gpu, { ...transparent, cull: 'back' });
  const wings = draw(gpu, { ...transparent, entry: { fragment: 'wing' } });
  const present = createPresent(gpu);
  let baked = false;
  return {
    encode(f: Frame, out: Target | Surface, time: number) {
      if (!baked) {
        coat.encode(f);
        baked = true;
      }
      if (out.size[0] !== scene.size[0] || out.size[1] !== scene.size[1]) scene.resize(out.size);
      coat.set({ layers: controls.layers });
      const seconds = controls.motion ? time : 0;
      const view = [...out.size, (controls.turn * Math.PI) / 180 + 0.09 * Math.sin(seconds * 1.4), coat.layers];
      for (const item of [background, solid, fur, wings]) item.set({ view, seconds });
      f.pass({ target: scene, clearDepth: 1 }, (pass) => {
        pass.draw(background);
        pass.draw(solid, { indices: model.opaque });
        pass.draw(fur, { indices: model.fur, firstInstance: 1, instances: coat.layers });
        pass.draw(wings, { firstIndex: model.opaque, indices: mesh.indexCount! - model.opaque });
      });
      present.encode(f, out, scene);
    },
    dispose() {
      for (const item of [background, solid, fur, wings, present, coat]) item.dispose();
      mesh.destroy();
      releaseTarget(scene);
    },
  };
}
