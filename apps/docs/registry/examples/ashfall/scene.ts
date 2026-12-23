import { compute, draw, effect, sampler, storage, target, texture, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { aerialPerspectiveVolumeUniform, createAerialPerspectiveVolume } from '../../aerial-perspective-volume/aerial-perspective-volume';
import { filmicToneCurvesHableUniform } from '../../filmic-tone-curves/filmic-tone-curves';
import { createFireSmokeSolver, type Vec3 } from '../../fire-smoke-solver/fire-smoke-solver';
import { createCloudNoise } from '../../perlin-worley-cloud-noise/cloud';
import { createPyramidBloom } from '../../pyramid-bloom/pyramid-bloom';
import { createSkyViewLut, skyViewLutUniform } from '../../sky-view-lut/sky-view-lut';
import { createVirtualPipeErosion } from '../../virtual-pipe-erosion/erosion';
import { createVolumeLighting } from '../../volume-lighting/volume-lighting';
import { createVolumeLoop } from '../../volume-loop/volume-loop';
import { coneField, LAND_CELLS } from './terrain';
import compositeShader from './passes/composite.wgsl';
import finishShader from './passes/finish.wgsl';
import flowShader from './passes/flow.wgsl';
import groundShader from './passes/ground.wgsl';
import mediumShader from './passes/medium.wgsl';
import packShader from './passes/pack.wgsl';
import plumeShader from './passes/plume.wgsl';
import ridgesShader from './passes/ridges.wgsl';
import shadeShader from './passes/shade.wgsl';
import skyShader from './passes/sky.wgsl';
import soilShader from './passes/soil.wgsl';

export interface AshfallView { readonly yaw: number; readonly distance: number; readonly height: number }
export const ASHFALL_VIEW: AshfallView = { yaw: 0, distance: 5000, height: 1080 };
const FOV = 0.50;
const LOOK: Vec3 = [430, 1730, 0];
/** Light of the dawn sky on the ash. */
const SKY_LIGHT: Vec3 = [0.20, 0.31, 0.52];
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
  /** Width of a cell of the simulation, metres. Default 16. */
  readonly cell?: number;
  /** Width of a cell of the recording, metres. Default 26. */
  readonly recordCell?: number;
  /** Share of the output's resolution the plume is drawn at. Default 1. */
  readonly plumeScale?: number;
  /** Speed of the wind, metres per second, from the left. Default 23. */
  readonly wind?: number;
  /** A shorter loop bakes faster and takes less memory. Default 40 frames over 80 seconds, 22 more takes, 48 seconds to rise. */
  readonly length?: AshfallLength;
}
export interface AshfallLength {
  readonly frames: number;
  /** Extra takes that hide the seam. */
  readonly overlap: number;
  readonly seconds: number;
  /** Seconds before the first take, until the column stands. */
  readonly rise: number;
}

const BOX: Vec3 = [3328, 2304, 1408];
/** The recording: 80 seconds of eruption in 40 frames, and 44 more seconds to hide the seam. */
const LENGTH: AshfallLength = { frames: 40, overlap: 22, seconds: 80, rise: 48 };
/** The longest step the simulation takes, seconds. */
const STEP = 0.16;

/**
 * Everything that is only needed while the eruption is baked: the simulation, its lighting and the passes that
 * feed the recording. Let go once the loop is complete.
 */
async function createBake(gpu: Gpu, loop: Awaited<ReturnType<typeof createVolumeLoop>>, cell: number, wind: number, rise: number) {
  const cells = BOX.map((metres) => 8 * Math.round(metres / cell / 8)) as [number, number, number];
  const origin: Vec3 = [-720, 1205, -0.5 * cells[2] * cell];
  const extent = cells.map((n) => n * cell) as unknown as Vec3;
  const solver = await createFireSmokeSolver(gpu, { size: cells, cell, origin,
    emitters: [
      { center: [0, 1245, 0], radius: [135, 60, 135], smoke: 14, temperature: 900, velocity: [4, 105, 0], push: 4, unrest: 1, scale: 105, softness: 0.3 },
    ],
    gas: { gravity: 9.81, swirl: 0.2, cooling: 0.02, wind: [wind, 0, 0.17 * wind], smokeLife: 90, smokeWeight: 0.003 } });
  const half = cells.map((n) => n / 2) as [number, number, number];
  const volume = (size: Vec3, format: 'rgba16float' | 'rgba8unorm') => texture(gpu, { kind: '3d', size, format, usage: ['texture_binding', 'storage_binding'] });
  const medium = volume(half, 'rgba16float'), packed = volume(loop.value.size, 'rgba8unorm');
  // A white sky: the recording keeps how much of it each place sees, and the shader brings the colour.
  const lighting = await createVolumeLighting(gpu, { medium, origin, extent, size: half, steps: 16, sunDirection: SUN, sky: [1, 1, 1] });
  const thicken = compute(gpu, mediumShader, { set: { gas: solver.gas, medium } });
  const pack = compute(gpu, packShader, { set: { gas: solver.gas, light: lighting.light, samp: solver.sampler, packed_: packed } });
  const coarse = loop.value.size.map((n) => Math.ceil(n / 2)) as [number, number, number];
  const sums = storage(gpu, 32 * coarse[0] * coarse[1] * coarse[2], 'read-write');
  const average = compute(gpu, flowShader, { set: { velocity: solver.velocity, gas: solver.gas, samp: solver.sampler, sums } });
  const groups = (n: readonly number[]) => n.map((v) => Math.ceil(v / 4)) as [number, number, number];
  const pace = Math.ceil(loop.interval / STEP), dt = loop.interval / pace;
  const wait = Math.ceil(rise / dt), total = wait + (loop.takes - 1) * pace + 1;
  let done = 0;
  return {
    origin, extent, cell, coarse,
    /** Share of the bake that is done. */
    get progress() { return done / total; },
    /** One step of the simulation, and a take when one is due. */
    step(frame: Frame, flow: ReturnType<typeof texture>) {
      solver.encode(frame, dt);
      const since = done - wait;
      done++;
      if (since < 0 || since % pace) return;
      frame.computePass((pass) => pass.dispatch(thicken, ...groups(half)));
      lighting.encode(frame);
      average.set({ grid: solver.grid, flow, begin: since === 0 ? 1 : 0 });
      frame.computePass((pass) => { pass.dispatch(pack, ...groups(loop.value.size)); pass.dispatch(average, ...groups(coarse)); });
      loop.record(frame, packed);
    },
    dispose() {
      for (const item of [solver, lighting, thicken, pack, average]) item.dispose();
      for (const t of [medium, packed]) t.destroy();
      (sums as { destroy?: () => void }).destroy?.();
    },
  };
}

export async function createAshfall(gpu: Gpu, output: Target | Surface, options: AshfallOptions = {}) {
  const { cell = 16, recordCell = 26, plumeScale: scale = 1, wind = 23 } = options;
  const { rise, ...length } = options.length ?? LENGTH;
  const kept = BOX.map((metres) => 8 * Math.round(metres / recordCell / 8)) as [number, number, number];
  // The end of the recording is laid over its start from the vent outwards, about as fast as the ash travels:
  // the seam moves with the ash instead of sweeping through it.
  const loop = await createVolumeLoop(gpu, { size: kept, ...length, sweep: { from: [0.22, 0, 0.5], to: [0.62, 1, 0.55], fade: 0.4 } });
  let bake: Awaited<ReturnType<typeof createBake>> | undefined = await createBake(gpu, loop, cell, wind, rise);
  const { origin, extent, coarse } = bake;
  const flow = texture(gpu, { kind: '3d', size: coarse, format: 'rgba16float', usage: ['texture_binding', 'storage_binding'] });
  const samp = loop.sampler;

  const field = coneField();
  const erosion = await createVirtualPipeErosion(gpu, { size: LAND_CELLS, initial: field });
  const original = storage(gpu, field.byteLength, 'read');
  original.write(field);
  const land = texture(gpu, { kind: '2d', size: [LAND_CELLS, LAND_CELLS], format: 'rgba16float', usage: ['texture_binding', 'storage_binding'] });
  const ridges = texture(gpu, { kind: '2d', size: [1536, 1536], format: 'rgba16float', usage: ['texture_binding', 'storage_binding'] });
  const raise = compute(gpu, ridgesShader, { set: { ridges } });
  const map = (size: number) => texture(gpu, { kind: '2d', size: [size, size], format: 'rgba8unorm', usage: ['texture_binding', 'storage_binding'] });
  const sunlit = map(1024), sunlitFar = map(1024);
  const shades = ([[sunlit, 6144], [sunlitFar, 60000]] as const).map(([sheet, width]) => compute(gpu, shadeShader, {
    set: { shade: { sun: SUN.map((v) => v / Math.hypot(...SUN)) as unknown as Vec3, width }, land, ridges, linear: samp, sunlit: sheet } }));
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
    set: { ...common, land, ridges, inscatter: air.inscatter, clearness: air.transmittance, recording: loop.recording, loop_: loop.value, sunlit, sunlitFar } });
  const backdrop = draw(gpu, { shader: skyShader, vertices: 3, depth: { compare: 'always', write: false }, set: common });
  const march = effect(gpu, plumeShader, { set: { loop_: loop.value, recording: loop.recording, flow, samp, noise: noise.base, tiled,
    transmittance: sky.transmittance, inscatter: air.inscatter, clearness: air.transmittance } });
  const composite = effect(gpu, compositeShader, { set: { samp } });
  const finish = effect(gpu, finishShader, { set: { curve: filmicToneCurvesHableUniform({ whitePoint: 8 }) } });
  let first = true;
  let seed = 0;

  return {
    loop,
    /** Share of the eruption that is baked, 0 to 1. */
    get progress() { return bake ? bake.progress : 1; },
    get ready() { return !bake; },
    /** Simulate `steps` more steps of the eruption into the recording. Does nothing once it is complete. */
    bake(frame: Frame, steps: number) {
      for (let i = 0; i < steps && !loop.ready; i++) bake?.step(frame, flow);
    },
    /** Free the simulation once the recording is complete and its last frame has been submitted. */
    settle() {
      if (!bake || !loop.ready) return;
      bake.dispose();
      bake = undefined;
    },
    /** `time` is in the eruption's own seconds and wraps with the loop. While baking, the newest take is shown. */
    encode(frame: Frame, out: Target | Surface, time: number, view: AshfallView = ASHFALL_VIEW, exposure = 1.3) {
      const moment = loop.ready ? time : (Math.max(loop.taken - 1, 0) % length.frames) * loop.interval;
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
        frame.computePass((pass) => { for (const shade of shades) pass.dispatch(shade, 128, 128); });
        noise.encode(frame);
        first = false;
      }
      const camera = ashfallCamera(now, view, time, scale);
      air.set({ camera: lens(now, camera.forward) });
      sky.encode(frame);
      air.encode(frame);
      const world = { camera, sky: skyViewLutUniform(sky),
        plume: { origin, cell: recordCell, extent, time: ((moment % length.seconds) + length.seconds) % length.seconds, sky: SKY_LIGHT, taken: Math.min(loop.taken, 1) } };
      backdrop.set({ camera, sky: world.sky });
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
      bake?.dispose();
      for (const item of [loop, erosion, settle, raise, ...shades, noise, sky, air, bloom, ground, backdrop, march, composite, finish]) item.dispose();
      for (const t of [flow, land, ridges, sunlit, sunlitFar]) t.destroy();
      (original as { destroy?: () => void }).destroy?.();
      for (const t of [scene, plume, lit, glowing]) (t as { destroy?: () => void }).destroy?.();
    },
  };
}
