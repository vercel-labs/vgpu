import {
  draw,
  effect,
  sampler,
  target,
  type Frame,
  type Target,
  type Surface,
  type Gpu,
} from 'vgpu';
import { meadow } from './meadow';
import garden from './garden.wgsl';
import shadow from './shadow.wgsl';
import sky from './sky.wgsl';
import valley from './valley.wgsl';

export async function createPicture(
  gpu: Gpu,
  output: Target | Surface,
  settings = { strength: 1, preserve: true }
) {
  const meshes = meadow(gpu);
  const map = target(gpu, { size: [1536, 1024], format: 'r32float', depth: true });
  const scene = target(gpu, { size: output.size, format: 'rgba16float', depth: true, msaa: true });
  const casts = meshes.map((geometry) => draw(gpu, { shader: shadow, geometry, cull: 'none' }));
  const views = meshes.map((geometry) => draw(gpu, { shader: garden, geometry, cull: 'none' }));
  const backdrop = draw(gpu, { shader: sky, vertices: 3, depth: false });
  const finish = effect(gpu, valley);
  const linearClamp = sampler(gpu, { minFilter: 'linear', magFilter: 'linear' });

  return {
    settings,
    encode(f: Frame, out: Target | Surface, time: number) {
      const [width, height] = out.size;
      if (scene.size[0] !== width || scene.size[1] !== height) scene.resize(out.size);
      const weather = [time, settings.strength, settings.preserve ? 0 : 1, width / height];
      f.pass({ target: map, clear: [1, 1, 1, 1] }, (pass) => {
        for (const cast of casts) {
          cast.set({ weather });
          pass.draw(cast);
        }
      });
      f.pass({ target: scene, clear: [0, 0, 0, 0] }, (pass) => {
        backdrop.set({ size: out.size });
        pass.draw(backdrop);
        for (const view of views) {
          view.set({ weather, shadows: map.color });
          pass.draw(view);
        }
      });
      finish.set({ scene: scene.color, linearClamp });
      f.pass(out, finish);
    },
    dispose() {
      backdrop.dispose();
      finish.dispose();
      for (const d of [...casts, ...views]) d.dispose();
      for (const mesh of meshes) mesh.destroy();
      for (const t of [map, scene]) (t as Target & { destroy(): void }).destroy();
    },
  };
}
