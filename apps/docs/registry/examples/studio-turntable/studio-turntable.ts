import { draw, geometry, target, effect, type Gpu, type Target, type Surface, type Frame } from 'vgpu';
import { createShProjection } from '../../sh-irradiance/sh-irradiance';
import { createSplitSumIbl } from '../../split-sum-ibl/split-sum-ibl';
import { createLtcTables } from '../../ltc-area-lights/ltc-area-lights';
import { createCharlieSheenTable } from '../../charlie-sheen/charlie-sheen';
import { multiscatterAverageAlbedoUniform } from '../../multiscatter-energy-compensation/multiscatter-energy-compensation';
import { studioMesh } from './mesh';
import room from './passes/room.wgsl';
import product from './passes/product.wgsl';
import finish from './passes/finish.wgsl';

export const initial = { angle: 0.32, pitch: 0.185, zoom: 1, film: 290, curve: 'Neutral' };
export async function createStudioTurntable(gpu: Gpu, output: Target | Surface) {
  const sh = await createShProjection(gpu);
  const ibl = await createSplitSumIbl(gpu, { levels: 6 });
  const ltc = createLtcTables(gpu);
  const sheen = createCharlieSheenTable(gpu);
  const environment = target(gpu, { size: [256, 128], format: 'rgba16float' });
  const image = target(gpu, { size: output.size, format: 'rgba16float', depth: true });
  const { vertices, indices } = studioMesh();
  const mesh = geometry(gpu, {
    buffers: [
      { data: vertices, stride: 28, attributes: { point: 'float32x3', normal: 'float32x3', part: 'float32' } },
    ],
    indices,
  });
  const illuminate = effect(gpu, room);
  const shade = draw(gpu, {
    shader: product,
    geometry: mesh,
    cull: 'back',
    depth: { write: true, compare: 'less' },
  });
  const display = effect(gpu, finish);
  const average = multiscatterAverageAlbedoUniform();
  return {
    // Submit separately, before the first view: prefiltered levels need a completed encoding.
    prepare(f: Frame) {
      f.pass(environment, illuminate);
      sh.encode(f, environment);
      ibl.encode(f, environment);
    },
    encode(f: Frame, out: Target | Surface, state: typeof initial) {
      const [w, h] = out.size;
      if (image.size[0] !== w || image.size[1] !== h) image.resize(out.size);
      const camera = {
        angle: state.angle,
        pitch: state.pitch,
        film: state.film,
        size: [w, h],
        focal: Math.min(w * 2.86, h * 2.13) * state.zoom,
        curve: ['Neutral', 'Reinhard', 'Hable'].indexOf(state.curve),
        encodeSrgb: out.format.endsWith('-srgb') ? 0 : 1,
      };
      shade.set({
        camera,
        average,
        sh: sh.coefficients,
        room: ibl.prefiltered,
        dfg: ibl.dfg,
        wrap: ibl.sampler,
        linearClamp: ibl.dfgSampler,
        matrixTable: ltc.matrix,
        amp: ltc.amplitude,
        cloth: sheen.texture,
      });
      f.pass({ target: image, clear: [0, 0, 0, 0] }, shade);
      display.set({ camera, image });
      f.pass(out, display);
    },
    dispose() {
      for (const item of [illuminate, shade, display, sh, ibl, ltc, sheen]) item.dispose();
      mesh.destroy();
      for (const t of [image, environment]) (t as Target & { destroy(): void }).destroy();
    },
  };
}
