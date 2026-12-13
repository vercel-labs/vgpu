import { pcssUniform } from '../pcss-shadows/pcss';
import {
  sampler,
  draw,
  effect,
  geometry,
  target,
  type Gpu,
  type Frame,
  type Target,
  type Surface,
} from 'vgpu';
import { geometry as decode, pose } from './pose';
import { lettering } from './lettering';
import figureShader from './passes/figure.wgsl';
import stageShader from './passes/stage.wgsl';
export const initial = { yaw: 0, linear: false, zoom: 1 };
export function createDancer(gpu: Gpu, size: readonly [number, number]) {
  const { vertices, indices } = decode();
  const mesh = geometry(gpu, {
    buffers: [
      {
        data: vertices,
        stride: 64,
        attributes: {
          position: 'float32x4',
          normal: 'float32x4',
          jointsIn: 'float32x4',
          weights: 'float32x4',
        },
      },
    ],
    indices,
  });
  const shadowMap = target(gpu, {
    size: [768, 768],
    label: 'key depth',
    format: 'rgba16float',
    depth: true,
    clearColor: [8, 0, 0, 1],
  });
  const figure = target(gpu, {
    size,
    label: 'figure',
    format: 'rgba8unorm',
    depth: true,
    msaa: true,
    clearColor: [0, 0, 0, 0],
  });
  const nearest = sampler(gpu, {
    minFilter: 'nearest',
    magFilter: 'nearest',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
  });
  const settings = pcssUniform({ near: 2.2, width: 4, lightRadius: 0.145, bias: 0.002 });
  const silhouette = draw(gpu, { shader: figureShader, geometry: mesh, cull: 'none' });
  const body = draw(gpu, { shader: figureShader, geometry: mesh, cull: 'none' });
  const stagePass = effect(gpu, stageShader);
  const title = lettering(gpu, size);
  const images = [shadowMap, figure];
  return {
    images,
    encode(frame: Frame, output: Target | Surface, time: number, state = initial) {
      const [w, h] = output.size;
      if (!w || !h) return;
      if (w !== figure.size[0] || h !== figure.size[1]) {
        figure.resize(output.size);
        title.resize(output.size);
      }
      const stage = {
        size: [w, h],
        time,
        yaw: state.yaw,
        linear: Number(state.linear),
        zoom: state.zoom,
        shadow: 0,
        pad: 0,
      };
      const q = pose(time);
      const palette = {
        joints: Array.from({ length: q.length / 8 }, (_, i) => ({
          real: Array.from(q.subarray(8 * i, 8 * i + 4)),
          dual: Array.from(q.subarray(8 * i + 4, 8 * i + 8)),
        })),
      };
      silhouette.set({ stage: { ...stage, shadow: 1 }, palette });
      body.set({ stage, palette });
      frame.pass(shadowMap, (p) => p.draw(silhouette));
      frame.pass(figure, (p) => p.draw(body));
      stagePass.set({ stage, figure, shadowMap, nearest, settings });
      frame.pass(output, stagePass);
      frame.pass({ target: output, clear: false }, (p) => p.draw(title.type));
    },
    dispose() {
      title.dispose();
      body.dispose();
      silhouette.dispose();
      stagePass.dispose();
      mesh.destroy();
      for (const t of images) (t as Target & { destroy?: () => void }).destroy?.();
    },
  };
}
