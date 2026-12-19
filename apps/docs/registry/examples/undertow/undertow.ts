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
import { createSkyViewLut } from '../../sky-view-lut/sky-view-lut';
import {
  createFroxelVolumetricFog,
  froxelVolumetricFogUniform,
} from '../../froxel-volumetric-fog/froxel-volumetric-fog';
import { pcssUniform } from '../../pcss-shadows/pcss';
import { geometry as decode, pose } from './pose';
import { seabed } from './seabed';
import reef from './passes/reef.wgsl';
import shadow from './passes/shadow.wgsl';
import water from './passes/water.wgsl';
export const initial = { yaw: 0, zoom: 1, linear: false, cel: true };
type Size = readonly [number, number];
function camera([w, h]: Size, { yaw, zoom }: typeof initial) {
  const aspect = w / h,
    focus = Math.min(1, (zoom - 1) / 1.7);
  const offset = [8 * Math.sin(yaw), 1.94, 8 * Math.cos(yaw)];
  return {
    aspect,
    position: [offset[0] + focus * 1.03, offset[1] + 1.33 - 0.61 * focus, offset[2] + 0.33 * focus] as const,
    forward: [-offset[0], -offset[1], -offset[2]] as const,
    up: [0, 1, 0] as const,
    verticalFov: 2 * Math.atan(Math.max(0.261, 0.399 / aspect) / zoom),
  };
}
export async function createUndertow(gpu: Gpu, size: Size) {
  const sky = await createSkyViewLut(gpu, {
    altitude: 2,
    sunDirection: [-0.58, 1, 0.32],
    sunIlluminance: [0.28, 2.6, 3.4],
  });
  const fog = await createFroxelVolumetricFog(gpu, {
    sky,
    camera: camera(size, initial),
    size: [32, 20, 32],
    maxDistance: 23,
    medium: {
      density: 0.057,
      baseHeight: 5,
      albedo: [0.18, 0.82, 1],
      ambient: 1.35,
      sun: 0.7,
      anisotropy: 0.28,
    },
  });
  const animal = decode(),
    bottom = seabed();
  const vertices = new Float32Array(animal.vertices.length + bottom.vertices.length);
  vertices.set(animal.vertices);
  vertices.set(bottom.vertices, animal.vertices.length);
  const indices = new Uint32Array(animal.indices.length + bottom.indices.length);
  indices.set(animal.indices);
  indices.set(
    bottom.indices.map((i) => i + animal.vertices.length / 16),
    animal.indices.length,
  );
  const mesh = geometry(gpu, {
    buffers: [
      {
        data: vertices,
        stride: 64,
        attributes: { position: 'float32x4', normal: 'float32x4', ids: 'float32x4', weights: 'float32x4' },
      },
    ],
    indices,
  });
  const map = target(gpu, {
    size: [1024, 1024],
    label: 'sun depth',
    format: 'rgba16float',
    depth: true,
    clearColor: [12, 0, 0, 1],
  });
  // Resolve a 2×2 grid on smaller displays; cap supersampling for large windows.
  const scale = ([w, h]: Size) => (w * h <= 1600 * 900 ? 2 : 1);
  const resolution = (s: Size): Size => [s[0] * scale(s), s[1] * scale(s)];
  const scene = target(gpu, {
    size: resolution(size),
    label: 'reef',
    colors: [{ format: 'rgba8unorm' }, { format: 'rgba16float' }],
    depth: true,
    clearColor: [0, 0, 0, 0],
  });
  const nearest = sampler(gpu, { minFilter: 'nearest', magFilter: 'nearest' });
  const settings = pcssUniform({ near: 3, width: 8, lightRadius: 0.21, bias: 0.012 });
  const celSettings = pcssUniform({ near: 3, width: 8, lightRadius: 0.085, bias: 0.012 });
  const cast = draw(gpu, { shader: shadow, geometry: mesh, cull: 'none' });
  const shade = draw(gpu, {
    shader: reef,
    geometry: mesh,
    cull: 'none',
    set: { map, nearest, settings, integrated: fog.integrated, filterFog: fog.sampler },
  });
  const finish = effect(gpu, water);
  return {
    images: [map, scene],
    encode(frame: Frame, output: Target | Surface, time: number, state = initial) {
      const [w, h] = output.size;
      if (!w || !h) return;
      const scaled = resolution(output.size);
      if (scaled[0] !== scene.size[0] || scaled[1] !== scene.size[1]) scene.resize(scaled);
      fog.set({ camera: camera(output.size, state) });
      const tide = { size: [w, h], time, linear: Number(state.linear), cel: Number(state.cel) };
      const q = pose(time);
      const rig = {
        joints: Array.from({ length: q.length / 8 }, (_, i) => ({
          real: Array.from(q.subarray(i * 8, i * 8 + 4)),
          dual: Array.from(q.subarray(i * 8 + 4, i * 8 + 8)),
        })),
      };
      sky.encode(frame);
      fog.encode(frame);
      cast.set({ tide, rig });
      frame.pass(map, (p) => p.draw(cast));
      shade.set({
        settings: state.cel ? celSettings : settings,
        tide: { ...tide, size: [...scaled] },
        rig,
        grid: froxelVolumetricFogUniform(fog),
      });
      // The second attachment carries positive camera depth. Empty water lies beyond the reef.
      scene.clearColor = state.cel ? [0, 0, 1, 30] : [0, 0, 0, 0];
      frame.pass(scene, (p) => p.draw(shade));
      finish.set({ scene: scene.color, guide: scene.colors[1]!, tide });
      frame.pass(output, finish);
    },
    dispose() {
      finish.dispose();
      shade.dispose();
      cast.dispose();
      mesh.destroy();
      fog.dispose();
      sky.dispose();
      for (const t of [scene, map]) (t as Target & { destroy?: () => void }).destroy?.();
    },
  };
}
