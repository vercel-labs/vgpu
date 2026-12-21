import { draw, geometry, target, effect, type Gpu, type Target, type Frame } from 'vgpu';
import { createShProjection } from '../../sh-irradiance/sh-irradiance';
import { createSkyViewLut, skyViewLutUniform } from '../../sky-view-lut/sky-view-lut';
import { hosekWilkieSkyState } from '../../hosek-wilkie-sky/hosek-wilkie-sky';
import {
  createAerialPerspectiveVolume,
  aerialPerspectiveVolumeUniform,
} from '../../aerial-perspective-volume/aerial-perspective-volume';
import {
  createFroxelVolumetricFog,
  froxelVolumetricFogUniform,
  froxelVolumetricFogShadowValue,
  type FroxelVolumetricFogCamera,
} from '../../froxel-volumetric-fog/froxel-volumetric-fog';
import { terrain } from './terrain';
import shadowShader from './passes/shadow.wgsl';
import ridges from './passes/ridges.wgsl';
import probe from './passes/probe.wgsl';
import atmosphere from './passes/atmosphere.wgsl';

export const initial = { yaw: -0.119, pitch: -0.051, zoom: 1, travel: 0, sky: 'Hosek-Wilkie', density: 0.00065 };
const altitude = 415;
export function valleyCamera(size: readonly number[], state: typeof initial): FroxelVolumetricFogCamera {
  const { pitch, zoom, travel } = state;
  const portrait = Math.max(0, Math.min(1, (1.15 - size[0]! / size[1]!) * 1.5));
  const yaw = state.yaw + 0.246 * portrait;
  return {
    position: [-85 + 42 * Math.sin(travel), altitude, -170 * (1 - Math.cos(travel))],
    forward: [Math.sin(yaw), Math.tan(pitch), -Math.cos(yaw)],
    up: [0, 1, 0],
    verticalFov: (0.63 + 0.32 * portrait) / zoom,
    aspect: size[0]! / size[1]!,
  };
}

// Orthographic map centred 3 km down the valley. Its depth increases away from the sun.
export function sunView() {
  const az = 0.29,
    el = 0.135;
  const x = Math.sin(az),
    z = Math.cos(az),
    c = Math.cos(el),
    s = Math.sin(el);
  const sunDirection: [number, number, number] = [x * c, s, -z * c];
  const radius = 5600,
    height = 1800,
    range = 32000;
  const viewProjection = [
    z / radius,
    (-s * x) / height,
    (-x * c) / range,
    0,
    0,
    c / height,
    -s / range,
    0,
    x / radius,
    (s * z) / height,
    (z * c) / range,
    0,
    (3000 * x) / radius,
    (3000 * s * z - 400 * c) / height,
    0.5 + (3000 * z * c + 400 * s) / range,
    1,
  ];
  return { sunDirection, viewProjection };
}

export async function createGoldenHourValley(gpu: Gpu, output: Target) {
  const { sunDirection, viewProjection } = sunView();
  const sky = await createSkyViewLut(gpu, { sunDirection, altitude, sunAngularRadius: 0.009 });
  const fit = hosekWilkieSkyState({ sunDirection, turbidity: 3.5 });
  const sh = await createShProjection(gpu);
  const camera = valleyCamera(output.size, initial);
  const air = await createAerialPerspectiveVolume(gpu, { sky, camera, maxDistance: 30000 });
  const map = target(gpu, { size: [2048, 1024], format: 'r8unorm', depth: 'depth32float' });
  const shadow = { map, viewProjection, bias: 0.00035 };
  const fog = await createFroxelVolumetricFog(gpu, {
    sky,
    camera,
    shadow,
    medium: { density: initial.density, baseHeight: 150, falloff: 124, anisotropy: 0.69, ambient: 0.4, sun: 1.3 },
    maxDistance: 4500,
    size: [192, 144, 192],
  });
  const land = target(gpu, { size: output.size, format: 'rgba16float', depth: true });
  const environment = target(gpu, { size: [128, 64], format: 'rgba16float' });
  const { vertices, indices } = terrain();
  const mesh = geometry(gpu, {
    buffers: [{ data: vertices, stride: 24, attributes: { point: 'float32x3', normal: 'float32x3' } }],
    indices,
  });
  const cast = draw(gpu, {
    shader: shadowShader,
    geometry: mesh,
    cull: 'none',
    depth: { write: true, compare: 'less' },
  });
  const project = draw(gpu, {
    shader: ridges,
    geometry: mesh,
    cull: 'none',
    depth: { write: true, compare: 'less' },
  });
  const light = effect(gpu, probe),
    finish = effect(gpu, atmosphere);
  const sunShadow = froxelVolumetricFogShadowValue(shadow);
  const bindings = { sky: skyViewLutUniform(sky), fit, table: sky.skyView, samp: sky.sampler };
  let lastSky = '';
  return {
    prepare(f: Frame) {
      sky.encode(f);
      cast.set({ shadow: sunShadow });
      f.pass({ target: map, clearDepth: 1 }, cast);
    },
    encode(f: Frame, out: Target, state: typeof initial) {
      if (land.size[0] !== out.size[0] || land.size[1] !== out.size[1]) land.resize(out.size);
      const view = valleyCamera(out.size, state);
      const analytic = state.sky === 'Hosek-Wilkie' ? 1 : 0;
      if (lastSky !== state.sky) {
        light.set({ ...bindings, analytic });
        f.pass(environment, light);
        sh.encode(f, environment);
        lastSky = state.sky;
      }
      air.set({ camera: view });
      fog.set({ camera: view, medium: { density: state.density } });
      air.encode(f);
      fog.encode(f);
      const grid = froxelVolumetricFogUniform(fog);
      project.set({ grid });
      f.pass({ target: land, clear: [0, 0, 0, 0] }, project);
      finish.set({
        ...bindings,
        analytic,
        grid,
        shadow: sunShadow,
        sunMap: map,
        compare: fog.shadowSampler,
        integrated: fog.integrated,
        air: aerialPerspectiveVolumeUniform(air),
        scatter: air.inscatter,
        through: air.transmittance,
        transmission: sky.transmittance,
        sh: sh.coefficients,
        land,
        encodeSrgb: out.format.endsWith('-srgb') ? 0 : 1,
      });
      f.pass(out, finish);
    },
    dispose() {
      for (const item of [cast, project, light, finish, fog, air, sh, sky]) item.dispose();
      mesh.destroy();
      for (const t of [environment, land, map]) (t as Target & { destroy(): void }).destroy();
    },
  };
}
