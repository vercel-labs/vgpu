import { compute, draw, effect, storage, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createBlellochScan } from '../../blelloch-scan/blelloch-scan';
import advectShader from './passes/advect.wgsl';
import compactShader from './passes/compact.wgsl';
import dustShader from './passes/dust.wgsl';
import resolveShader from './passes/resolve.wgsl';

const count = 1 << 20;
export const defaults = { yaw: 0, zoom: 1, turbulence: 1 };

export async function createCurlSmoke(gpu: Gpu, size: readonly [number, number]) {
  const scan = await createBlellochScan(gpu, { maxCount: count });
  const particles = storage(gpu, count * 16, 'read-write');
  const moved = storage(gpu, count * 16, 'read-write');
  const flags = storage(gpu, count * 4, 'read-write');
  const ranks = storage(gpu, count * 4, 'read-write');
  const hdr = target(gpu, { size, format: 'rgba16float' });
  const advect = compute(gpu, advectShader, { set: { particles, moved, flags } });
  const compact = compute(gpu, compactShader, { set: { particles, moved, flags, ranks, total: scan.total } });
  const dust = draw(gpu, {
    shader: dustShader,
    vertices: 6,
    instances: count,
    blend: { color: { src: 'one', dst: 'one' }, alpha: { src: 'one', dst: 'one' } },
    set: { particles },
  });
  const resolve = effect(gpu, resolveShader);
  let generation = 0;
  let time = 0;
  function dispose() {
    for (const pass of [advect, compact, dust, resolve, scan]) pass.dispose();
    for (const resource of [particles, moved, flags, ranks, hdr]) {
      (resource as { destroy?: () => void }).destroy?.();
    }
  }
  try {
    await Promise.all([advect.compile(), compact.compile()]);
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    hdr,
    dispose,
    reset() {
      generation = time = 0;
    },
    resize(next: readonly [number, number]) {
      if (next[0] !== hdr.size[0] || next[1] !== hdr.size[1]) hdr.resize(next);
    },
    encode(f: Frame, output: Target | Surface, dt: number, settings = defaults) {
      const stepInfo = { dt, time, generation, turbulence: settings.turbulence };
      advect.set({ stepInfo });
      compact.set({ stepInfo });
      f.computePass({ label: 'advect' }, pass => pass.dispatch(advect, count / 128));
      scan.encode(f, flags, ranks, count);
      f.computePass({ label: 'compact' }, pass => pass.dispatch(compact, count / 128));
      time += dt;
      generation++;
      dust.set({ camera: { size: [...output.size], yaw: settings.yaw + 0.18 * Math.sin(0.24 * time), zoom: settings.zoom } });
      f.pass(hdr, dust);
      resolve.set({ light: hdr });
      f.pass(output, resolve);
    },
  };
}
