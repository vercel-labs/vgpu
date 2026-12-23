import { compute, draw, effect, geometry, storage, target, texture, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { filmicToneCurvesHableUniform } from '../../filmic-tone-curves/filmic-tone-curves';
import { createFireSmokeSolver } from '../../fire-smoke-solver/fire-smoke-solver';
import { createFireSpread, fireSpreadNearest, fireSpreadPoints, type Vec3 } from '../../fire-spread/fire-spread';
import { createLumaEdgeAa } from '../../luma-edge-aa/luma-edge-aa';
import { createPyramidBloom } from '../../pyramid-bloom/pyramid-bloom';
import { createVolumeLighting } from '../../volume-lighting/volume-lighting';
import { stagModel } from './model';
import beachShader from './passes/beach.wgsl';
import finishShader from './passes/finish.wgsl';
import fireShader from './passes/fire.wgsl';
import layShader from './passes/lay.wgsl';
import mediumShader from './passes/medium.wgsl';
import mirrorShader from './passes/mirror.wgsl';
import sparksShader from './passes/sparks.wgsl';
import sparksDrawShader from './passes/sparks-draw.wgsl';
import stagShader from './passes/stag.wgsl';

export interface StagView {
  /** Radians around the stag, 0 with it seen from the side. */
  readonly yaw: number;
  /** Height of the eye, metres. */
  readonly height: number;
  /** Metres from the stag. */
  readonly distance: number;
}
export const STAG_VIEW: StagView = { yaw: 0, height: 1.22, distance: 8.4 };
const LOOK: Vec3 = [0.95, 1.36, 0];
const SPARKS = 420;
/** Where the fire starts: at the hind hooves and the raised foreleg. */
const MATCHES: readonly (readonly [Vec3, number])[] = [[[-0.66, 0.08, 0.16], 0.12], [[-0.5, 0.08, -0.16], 0.12], [[0.56, 0.1, 0.15], 0.1]];

export function stagCamera(size: readonly number[], view: StagView, time: number, scale = 1) {
  const aspect = size[0]! / size[1]!;
  // Narrow windows step back and centre the stag.
  const narrow = Math.min(1, Math.max(0, (1.5 - aspect) / 0.8));
  const distance = view.distance * Math.max(1, 1.0 / aspect);
  const look: Vec3 = [LOOK[0] * (1 - narrow) + 0.15 * narrow, LOOK[1], LOOK[2]];
  const eye: Vec3 = [look[0] + Math.sin(view.yaw) * distance, view.height, look[2] + Math.cos(view.yaw) * distance];
  const to = look.map((v, i) => v - eye[i]!), length = Math.hypot(...to);
  const forward = to.map((v) => v / length) as unknown as Vec3;
  const flat = Math.hypot(forward[0], forward[2]);
  const right: Vec3 = [-forward[2] / flat, 0, forward[0] / flat];
  const up: Vec3 = [-right[2] * forward[1], flat, right[0] * forward[1]];
  return { eye, focal: 3.35, right, aspect, up, time, forward, near: 0.1, size: [size[0]!, size[1]!] as const, scale, pad: 0 };
}
type Camera = ReturnType<typeof stagCamera>;
/** The same eye under the ground: what it sees of the world is what the wet sand reflects. */
const mirrored = (c: Camera, size: readonly number[], scale: number): Camera => ({ ...c, eye: [c.eye[0], -c.eye[1], c.eye[2]],
  up: [c.up[0], -c.up[1], c.up[2]], forward: [c.forward[0], -c.forward[1], c.forward[2]], right: [c.right[0], -c.right[1], c.right[2]], size: [size[0]!, size[1]!], scale });

export interface BurningStagOptions {
  /** Width of a cell of the fire, metres. Default 0.025. */
  readonly cell?: number;
  /** Share of the output's resolution the fire is drawn at. Default 1. */
  readonly fireScale?: number;
}

export async function createBurningStag(gpu: Gpu, output: Target | Surface, options: BurningStagOptions = {}) {
  const cell = options.cell ?? 0.025, fireScale = options.fireScale ?? 1;
  const cells = [3.8, 4.2, 1.6].map((metres) => 8 * Math.round(metres / cell / 8)) as [number, number, number];
  const origin: Vec3 = [-2.45, 0, -0.5 * cells[2] * cell];
  const model = stagModel();
  const points = fireSpreadPoints(model.positions, model.indices, cell);
  // Antler tips and slivers give less than the thick branches low down.
  for (let i = 0; i < points.length; i += 4) points[i + 3] = points[i + 1]! > 1.95 ? 0.45 : 1;
  const spread = await createFireSpread(gpu, { points, catchTime: 1.0, burnTime: 30, variety: 0.7, reach: 0.045, coolTime: 5 });
  const solver = await createFireSmokeSolver(gpu, { size: cells, cell, origin, wicks: { points: spread.wicks, fuel: 9, scale: 0.12, unrest: 0.85 },
    gas: { gravity: 6, swirl: 0.45, expansion: 1.8, burnRate: 7, flameLife: 0.12, mixing: 1, smokeYield: 0.95, smokeLife: 6, cooling: 1.1 } });
  const half = cells.map((n) => n / 2) as [number, number, number];
  const medium = texture(gpu, { kind: '3d', size: half, format: 'rgba16float', usage: ['texture_binding', 'storage_binding'] });
  const lighting = await createVolumeLighting(gpu, { medium, origin, extent: cells.map((n) => n * cell) as unknown as Vec3, size: half, steps: 8 });

  const { size } = output;
  const share = (s: readonly number[], k: number): [number, number] => [Math.ceil(s[0]! * k), Math.ceil(s[1]! * k)];
  const hdr = { format: 'rgba16float' as const };
  const glass = target(gpu, { size: share(size, 0.5), ...hdr, depth: true });
  const glassFire = target(gpu, { size: share(size, 0.5), ...hdr });
  const glassLit = target(gpu, { size: share(size, 0.5), ...hdr });
  const scene = target(gpu, { size, ...hdr, depth: true, msaa: !gpu.device.isCompatibilityMode, label: 'burning-stag' });
  const fire = target(gpu, { size: share(size, fireScale), ...hdr });
  const lit = target(gpu, { size, ...hdr });
  const glowing = target(gpu, { size, ...hdr });
  const graded = target(gpu, { size, format: 'rgba8unorm' });
  const bloom = createPyramidBloom(gpu, { size, intensity: 0.07, radius: 1.1 });
  const smooth = createLumaEdgeAa(gpu);

  const mesh = geometry(gpu, { indices: model.indices, buffers: [
    { data: model.positions, attributes: { point: { format: 'float32x3', location: 0 } } },
    { data: model.looks, attributes: { look: { format: 'float32x4', location: 1 } } },
    { data: fireSpreadNearest(model.positions, points), attributes: { nearest: { format: 'uint32', location: 2 } } },
  ] });
  const { lamp } = lighting;
  const wood = () => draw(gpu, { shader: stagShader, geometry: mesh, depth: { compare: 'less', write: true },
    set: { lamp, grid: solver.grid, gas: solver.gas, samp: solver.sampler } });
  const flames = () => effect(gpu, fireShader, { set: { grid: solver.grid, box: lighting.box, gas: solver.gas, light: lighting.light, samp: solver.sampler } });
  const stag = wood(), glassStag = wood(), march = flames(), glassMarch = flames();
  const beach = draw(gpu, { shader: beachShader, vertices: 3, depth: { compare: 'always', write: false }, set: { samp: solver.sampler, lamp } });
  const join = effect(gpu, mirrorShader);
  const lay = effect(gpu, layShader, { set: { samp: solver.sampler } });
  const thicken = compute(gpu, mediumShader, { set: { gas: solver.gas, medium } });
  const sparks = storage(gpu, 32 * SPARKS, 'read-write');
  const flight = texture(gpu, { kind: '2d', size: [SPARKS, 2], format: 'rgba16float', usage: ['texture_binding', 'storage_binding'] });
  const fly = compute(gpu, sparksShader, { set: { sparks, flight, wicks: spread.wicks, velocity: solver.velocity, samp: solver.sampler } });
  const streaks = draw(gpu, { shader: sparksDrawShader, vertices: 6, instances: SPARKS, blend: 'additive', depth: false, set: { flight } });
  const finish = effect(gpu, finishShader, { set: { curve: filmicToneCurvesHableUniform({ whitePoint: 9 }) } });
  let burning = 0, tick = 0;

  return {
    solver, spread, points,
    /** Seconds since the first match. */
    get time() { return burning; },
    /** Hold a match to the wood within `radius` metres of a place. */
    ignite(place: Vec3, radius = 0.12) { spread.ignite(place, radius); },
    /** A fresh stag, lit again at its feet. */
    relight() { spread.reset(); burning = 0; },
    /** Advance the fire by `dt` seconds. */
    step(frame: Frame, dt: number) {
      if (burning === 0) for (const [place, radius] of MATCHES) spread.ignite(place, radius);
      // An evening breeze off the land: from the right, never quite steady.
      const wave = (rate: number, phase: number) => Math.sin(rate * burning + phase);
      solver.set({ gas: { wind: [-0.34 - 0.20 * wave(0.41, 0.6) * wave(0.17, 1.1) - 0.10 * wave(1.3, 2), 0, 0.10 * wave(0.33, 2.2)] } });
      spread.encode(frame, solver, dt);
      solver.encode(frame, dt);
      burning += dt;
      fly.set({ grid: solver.grid, tick: { dt, seed: tick++, wicks: spread.count, pad: 0 } });
      frame.computePass((pass) => pass.dispatch(fly, Math.ceil(SPARKS / 64)));
    },
    encode(frame: Frame, out: Target | Surface, time: number, view: StagView = STAG_VIEW, exposure = 1.55) {
      const now = out.size;
      if (scene.size[0] !== now[0] || scene.size[1] !== now[1]) {
        for (const t of [scene, lit, glowing, graded]) t.resize(now);
        for (const t of [glass, glassFire, glassLit]) t.resize(share(now, 0.5));
        fire.resize(share(now, fireScale));
        bloom.resize(now);
      }
      const camera = stagCamera(now, view, time, fireScale);
      const below = mirrored(camera, glass.size, 1);
      frame.computePass((pass) => pass.dispatch(thicken, ...(half.map((n) => Math.ceil(n / 4)) as [number, number, number])));
      lighting.encode(frame);
      const { state } = spread;
      glassStag.set({ camera: below, state });
      frame.pass({ target: glass, clear: [0, 0, 0, 60] }, glassStag);
      glassMarch.set({ camera: below, scene: glass });
      frame.pass(glassFire, glassMarch);
      join.set({ scene: glass, fire: glassFire });
      frame.pass(glassLit, join);
      beach.set({ camera, mirror: glassLit });
      stag.set({ camera, state });
      frame.pass({ target: scene, clear: [0, 0, 0, 60] }, (pass) => { pass.draw(beach); pass.draw(stag); });
      march.set({ camera, scene });
      frame.pass(fire, march);
      lay.set({ scene, fire });
      frame.pass(lit, lay);
      streaks.set({ camera, scene });
      frame.pass({ target: lit, clear: false }, streaks);
      bloom.encode(frame, lit, glowing);
      finish.set({ image: glowing, finish: { size: [now[0], now[1]], exposure, seed: tick } });
      frame.pass(graded, finish);
      smooth.encode(frame, graded, out);
    },
    dispose() {
      for (const item of [solver, spread, lighting, bloom, smooth, stag, glassStag, march, glassMarch, beach, join, lay, thicken, fly, streaks, finish]) item.dispose();
      for (const t of [medium, flight]) t.destroy();
      (sparks as { destroy?: () => void }).destroy?.();
      mesh.destroy();
      for (const t of [glass, glassFire, glassLit, scene, fire, lit, glowing, graded]) (t as { destroy?: () => void }).destroy?.();
    },
  };
}
