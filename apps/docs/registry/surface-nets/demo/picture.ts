import {
  draw,
  storage,
  target,
  type Draw,
  type Frame,
  type Gpu,
  type StorageBuffer,
  type Surface,
  type Target,
} from 'vgpu';
import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import { createSurfaceNets, type SurfaceNets } from '../surface-nets';
import shader from './mesh.wgsl';
import { NO_ORBIT, type PageOrbitView } from '../../page-support/orbit';

export async function createSurfaceNetsView(gpu: Gpu) {
  const samples = Uint32Array.from({ length: 33 ** 3 }, (_, i) => {
    const x = (i % 33) - 16,
      y = (Math.floor(i / 33) % 33) - 16,
      z = Math.floor(i / 1089) - 16;
    return +(Math.hypot(Math.hypot(x, y) - 10, z) < 4.7);
  });
  // The torus meets a grid line at most four times. Reserve the corresponding triangles.
  const vertices = 3 * 33 ** 2 * 4 * 6;
  const mask = storage(gpu, samples.byteLength, 'read-write');
  const releases: (() => void)[] = [() => (mask as StorageBuffer & { destroy?: () => void }).destroy?.()];
  const dispose = () => {
    while (releases.length) releases.pop()!();
  };
  try {
    mask.write(samples);
    const linear = target(gpu, { size: [1, 1], format: 'rgba16float', depth: true });
    releases.push(() => releaseTarget(linear));
    const present = createPresent(gpu);
    releases.push(() => present.dispose());
    const views: { net: SurfaceNets; mesh: Draw }[] = [];
    for (const iterations of [0, 8]) {
      const net = await createSurfaceNets(gpu, { size: [33, 33, 33], iterations });
      releases.push(() => net.dispose());
      const mesh = draw(gpu, {
        shader,
        vertices,
        depth: { write: true, compare: 'less' },
        set: {
          positions: net.positions,
          indices: net.indices,
          count: net.indexCount,
        },
      });
      releases.push(() => mesh.dispose());
      views.push({ net, mesh });
    }
    return {
      orbit: { pitch: [-0.9, 0.9], zoom: [0.7, 1.5] } as const,
      encode(frame: Frame, output: Target | Surface, time: number, _deltaSeconds = 0, orbit: PageOrbitView = NO_ORBIT) {
        const [w, h] = output.size;
        if (linear.size[0] !== w || linear.size[1] !== h) linear.resize(output.size);
        const wide = w >= h;
        const radius = Math.min(wide ? w / 2 : w, wide ? h : h / 2) * 0.94;
        views.forEach(({ net, mesh }, i) => {
          net.encode(frame, mask);
          const shift = wide ? [i - 0.5, 0] : [0, 0.5 - i];
          mesh.set({ camera: { scale: [radius / w, radius / h], shift, angle: 0.78 + 0.52 * Math.sin(time * 0.65), orbit: [orbit.yaw, orbit.pitch, orbit.zoom] } });
        });
        frame.pass({ target: linear, clear: [0.004, 0.009, 0.02, 1], clearDepth: 1 }, (pass) => {
          for (const { mesh } of views) pass.draw(mesh);
        });
        present.encode(frame, output, linear);
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
