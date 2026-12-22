import { compute, draw, effect, sampler, storage, target, texture, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { aerialPerspectiveVolumeUniform, createAerialPerspectiveVolume } from '../../aerial-perspective-volume/aerial-perspective-volume';
import { filmicToneCurvesHableUniform } from '../../filmic-tone-curves/filmic-tone-curves';
import { createFireSmokeSolver, type Vec3 } from '../../fire-smoke-solver/fire-smoke-solver';
import { createCloudNoise } from '../../perlin-worley-cloud-noise/cloud';
import { createPyramidBloom } from '../../pyramid-bloom/pyramid-bloom';
import { createSkyViewLut, skyViewLutUniform } from '../../sky-view-lut/sky-view-lut';
import { createVirtualPipeErosion } from '../../virtual-pipe-erosion/erosion';
import { createVolumeLighting } from '../../volume-lighting/volume-lighting';
import { coneField, LAND_CELLS } from './terrain';
import compositeShader from './passes/composite.wgsl';
import finishShader from './passes/finish.wgsl';
import groundShader from './passes/ground.wgsl';
import mediumShader from './passes/medium.wgsl';
import plumeShader from './passes/plume.wgsl';
import ridgesShader from './passes/ridges.wgsl';
import skyShader from './passes/sky.wgsl';
import soilShader from './passes/soil.wgsl';

export interface AshfallView { readonly yaw: number; readonly distance: number; readonly height: number }
export const ASHFALL_VIEW: AshfallView = { yaw: 0, distance: 5000, height: 1080 };
const FOV = 0.50;
const LOOK: Vec3 = [430, 1730, 0];
export const SUN: Vec3 = [0.88, 0.098, 0.22];

export function ashfallCamera(size: readonly number[], view: AshfallView, time: number, plumeScale = 1) {
  const aspect = size[0]! / size[1]!;
  const distance = view.distance * Math.max(1, 1.45 / aspect);
  const eye: Vec3 = [LOOK[0] + Math.sin(view.yaw) * distance, view.height, LOOK[2] + Math.cos(view.yaw) * distance];
  const to = LOOK.map((v, i) => v - eye[i]!);
  const length = Math.hypot(...to);
  const forward = to.map((v) => v / length) as unknown as Vec3;
  const flat = Math.hypot(forward[0], forward[2]);
  const right: Vec3 = [-forward[2] / flat, 0, forward[0] / flat];
  const up: Vec3 = [-right[2] * forward[1], flat, right[0] * forward[1]];
  return { eye, focal: 1 / Math.tan(FOV / 2), right, aspect, up, near: 20, forward, time, size: [size[0]!, size[1]!] as const, plumeScale, pad: 0 };
}

export interface AshfallOptions {
  /** Width of a cell of the plume, metres. Default 16. */
  readonly cell?: number;
  /** Share of the output's resolution the plume is drawn at. Default 1. */
  readonly plumeScale?: number;
}

export async function createAshfall(gpu: Gpu, output: Target | Surface, options: AshfallOptions = {}) {
  const cell = options.cell ?? 16;
  const scale = options.plumeScale ?? 1;
  const cells = [3328, 2304, 1408].map((metres) => 8 * Math.round(metres / cell / 8)) as [number, number, number];
  const origin: Vec3 = [-720, 1205, -0.5 * cells[2] * cell];
  const extent = cells.map((n) => n * cell) as unknown as Vec3;
  const solver = await createFireSmokeSolver(gpu, { size: cells, cell, origin,
    emitters: [
      { center: [0, 1245, 0], radius: [135, 60, 135], smoke: 14, temperature: 900, velocity: [4, 105, 0], push: 4, unrest: 1, scale: 105, softness: 0.3 },
    ],
    gas: { gravity: 9.81, swirl: 0.2, cooling: 0.02, wind: [23, 0, 4], smokeLife: 90, smokeWeight: 0.003 } });
  const half = cells.map((n) => n / 2) as [number, number, number];
  const medium = texture(gpu, { kind: '3d', size: half, format: 'rgba16float', usage: ['texture_binding', 'storage_binding'] });
  const lighting = await createVolumeLighting(gpu, { medium, origin, extent, size: half, steps: 16, sunDirection: SUN, sky: [0.20, 0.31, 0.52] });

  const field = coneField();
  const erosion = await createVirtualPipeErosion(gpu, { size: LAND_CELLS, initial: field });
  const original = storage(gpu, field.byteLength, 'read');
  original.write(field);
  const land = texture(gpu, { kind: '2d', size: [LAND_CELLS, LAND_CELLS], format: 'rgba16float', usage: ['texture_binding', 'storage_binding'] });
  const ridges = texture(gpu, { kind: '2d', size: [1536, 1536], format: 'rgba16float', usage: ['texture_binding', 'storage_binding'] });
  const raise = compute(gpu, ridgesShader, { set: { ridges } });
  const settle = compute(gpu, soilShader, { set: { initial: original, simulated: erosion.state, flux: erosion.flux, land } });
  const noise = await createCloudNoise(gpu);
  const tiled = sampler(gpu, { minFilter: 'linear', magFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });

  const sky = await createSkyViewLut(gpu, { sunDirection: SUN, altitude: ASHFALL_VIEW.height, sunIlluminance: [20, 20, 20] });
  const { size } = output;
  const lens = (now: readonly number[], forward: Vec3) => ({ forward, up: [0, 1, 0] as const, verticalFov: FOV, aspect: now[0]! / now[1]! });
  const air = await createAerialPerspectiveVolume(gpu, { sky, maxDistance: 60000, camera: lens(size, [0, 0, -1]) });
  const plumeSize = (s: readonly number[]): [number, number] => [Math.ceil(s[0]! * scale), Math.ceil(s[1]! * scale)];
  const hdr = { format: 'rgba16float' as const };
  const scene = target(gpu, { size, ...hdr, depth: true, msaa: !gpu.device.isCompatibilityMode, label: 'ashfall-scene' });
  const plume = target(gpu, { size: plumeSize(size), ...hdr });
  const lit = target(gpu, { size, ...hdr });
  const glowing = target(gpu, { size, ...hdr });
  const bloom = createPyramidBloom(gpu, { size, intensity: 0.05, radius: 1 });
  const common = { skyView: sky.skyView, transmittance: sky.transmittance, linear: sky.sampler };
  const ground = draw(gpu, { shader: groundShader, vertices: 6 * 512 * 210, depth: { compare: 'less', write: true },
    set: { ...common, land, ridges, inscatter: air.inscatter, clearness: air.transmittance, medium, box: lighting.box } });
  const backdrop = draw(gpu, { shader: skyShader, vertices: 3, depth: { compare: 'always', write: false }, set: common });
  const thicken = compute(gpu, mediumShader, { set: { gas: solver.gas, medium } });
  const march = effect(gpu, plumeShader, { set: { grid: solver.grid, box: lighting.box, gas: solver.gas, light: lighting.light, samp: solver.sampler,
    velocity: solver.velocity, noise: noise.base, tiled, transmittance: sky.transmittance, inscatter: air.inscatter, clearness: air.transmittance } });
  const composite = effect(gpu, compositeShader, { set: { samp: solver.sampler } });
  const finish = effect(gpu, finishShader, { set: { curve: filmicToneCurvesHableUniform({ whitePoint: 8 }) } });
  let first = true;
  let seed = 0;

  return {
    solver,
    /** Speed of the wind, metres per second, from the left. */
    set({ wind }: { readonly wind: number }) { solver.set({ gas: { wind: [wind, 0, 0.17 * wind] } }); },
    /** Advance the eruption by `dt` seconds. */
    step(frame: Frame, dt: number) { solver.encode(frame, dt); },
    /** `time` is the eruption's own clock: the seconds given to `step` so far. */
    encode(frame: Frame, out: Target | Surface, time: number, view: AshfallView = ASHFALL_VIEW, exposure = 1.3) {
      const now = out.size;
      if (scene.size[0] !== now[0] || scene.size[1] !== now[1]) {
        for (const t of [scene, lit, glowing]) t.resize(now);
        plume.resize(plumeSize(now));
        bloom.resize(now);
      }
      if (first) {
        erosion.set({ rain: 0.010, evaporation: 0.08, capacity: 0.10, dissolve: 0.65, deposit: 0.35, minTilt: 0.012, depthRamp: 0.5 });
        for (let i = 0; i < 420; i++) erosion.encode(frame, 0.025);
        frame.computePass((pass) => {
          pass.dispatch(settle, LAND_CELLS / 8, LAND_CELLS / 8);
          pass.dispatch(raise, 192, 192);
        });
        noise.encode(frame);
        first = false;
      }
      const camera = ashfallCamera(now, view, time, scale);
      air.set({ camera: lens(now, camera.forward) });
      sky.encode(frame);
      air.encode(frame);
      frame.computePass((pass) => pass.dispatch(thicken, ...(half.map((n) => Math.ceil(n / 4)) as [number, number, number])));
      lighting.encode(frame);
      const world = { camera, sky: skyViewLutUniform(sky) };
      backdrop.set(world);
      ground.set({ ...world, air: aerialPerspectiveVolumeUniform(air) });
      frame.pass({ target: scene, clear: [0, 0, 0, 60000] }, (pass) => { pass.draw(backdrop); pass.draw(ground); });
      march.set({ ...world, air: aerialPerspectiveVolumeUniform(air), scene });
      frame.pass(plume, march);
      composite.set({ scene, plume });
      frame.pass(lit, composite);
      bloom.encode(frame, lit, glowing);
      finish.set({ image: glowing, finish: { size: [now[0], now[1]], exposure, seed: seed++ } });
      frame.pass(out, finish);
    },
    dispose() {
      for (const item of [solver, lighting, erosion, settle, raise, noise, sky, air, bloom, ground, backdrop, thicken, march, composite, finish]) item.dispose();
      for (const t of [medium, land, ridges]) t.destroy();
      (original as { destroy?: () => void }).destroy?.();
      for (const t of [scene, plume, lit, glowing]) (t as { destroy?: () => void }).destroy?.();
    },
  };
}
