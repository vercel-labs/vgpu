import { compute, draw, effect, geometry, sampler, storage, target, texture, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { bokehGatherDofScale, createBokehGatherDof } from '../../bokeh-gather-dof/bokeh-gather-dof';
import { filmicToneCurvesHableUniform } from '../../filmic-tone-curves/filmic-tone-curves';
import { createFireSmokeSolver, type FireSmokeEmitter, type Vec3 } from '../../fire-smoke-solver/fire-smoke-solver';
import { createLumaEdgeAa } from '../../luma-edge-aa/luma-edge-aa';
import { createPyramidBloom } from '../../pyramid-bloom/pyramid-bloom';
import { createVolumeLighting } from '../../volume-lighting/volume-lighting';
import { campfireModel } from './model';
import compositeShader from './passes/composite.wgsl';
import depthShader from './passes/depth.wgsl';
import fernsShader from './passes/ferns.wgsl';
import finishShader from './passes/finish.wgsl';
import forestShader from './passes/forest.wgsl';
import groundShader from './passes/ground.wgsl';
import mediumShader from './passes/medium.wgsl';
import needlesShader from './passes/needles.wgsl';
import shadeShader from './passes/shade.wgsl';
import skyShader from './passes/sky.wgsl';
import solidShader from './passes/solid.wgsl';
import sparksShader from './passes/sparks.wgsl';
import sparksDrawShader from './passes/sparks-draw.wgsl';
import surfaceShader from './passes/surface.wgsl';
import volumeShader from './passes/volume.wgsl';

export interface CampfireView {
  /** Radians around the fire, 0 in front. */
  readonly yaw: number;
  /** Radians above the ground's plane. */
  readonly pitch: number;
  /** Metres from the fire. */
  readonly distance: number;
}
export const CAMPFIRE_VIEW: CampfireView = { yaw: 0, pitch: 0.105, distance: 2.5 };
const SPARKS = 170;
const LENS = { focalLength: 50, aperture: 2, maxRadius: 12 };
const FOCUS: Vec3 = [0.05, 0.42, 0];

export function campfireCamera(size: readonly number[], view: CampfireView, time: number, fireScale = 1) {
  const aspect = size[0]! / size[1]!;
  const { yaw, pitch } = view;
  // Narrow windows step back until the ring of stones fits.
  const distance = view.distance * Math.max(1, 1.12 / aspect);
  const back = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  const eye = FOCUS.map((v, i) => v + back[i]! * distance) as [number, number, number];
  return {
    eye, focal: 1 / Math.tan(0.262), right: [Math.cos(yaw), 0, -Math.sin(yaw)] as Vec3, aspect,
    up: [-Math.sin(pitch) * Math.sin(yaw), Math.cos(pitch), -Math.sin(pitch) * Math.cos(yaw)] as Vec3, near: 0.05,
    forward: back.map((v) => -v) as unknown as Vec3, time, size: [size[0]!, size[1]!] as const, fireScale, pad: 0,
  };
}

/** The breeze and the pace of the fire at a time in seconds. */
export function campfireDraught(time: number): { wind: Vec3; fuel: number } {
  const wave = (rate: number, phase: number) => Math.sin(rate * time + phase);
  return {
    wind: [0.10 + 0.34 * wave(0.61, 0.4) * wave(0.23, 1.2) + 0.16 * wave(1.7, 2), 0, 0.05 + 0.20 * wave(0.47, 3.1)],
    fuel: 0.74 + 0.16 * wave(0.83, 0.6) + 0.10 * wave(2.1, 1.9),
  };
}

export interface CampfireOptions {
  /** Width of a cell of the fire, metres. Default 0.0125. */
  readonly cell?: number;
  /** Share of the output's resolution the fire is drawn at. Default 1. */
  readonly fireScale?: number;
}

export async function createCampfire(gpu: Gpu, output: Target | Surface, options: CampfireOptions = {}) {
  const cell = options.cell ?? 0.0125;
  const cells = [1.6, 1.8, 1.2].map((metres) => 8 * Math.round(metres / cell / 8)) as [number, number, number];
  const origin: Vec3 = [-0.62, 0, -0.5 * cells[2] * cell];
  const model = campfireModel();
  const solid = texture(gpu, { kind: '3d', size: cells, format: 'rgba8unorm', usage: ['texture_binding', 'storage_binding'] });
  const seeps: FireSmokeEmitter[] = model.props.logs.slice(0, 5).map((log) => {
    // Gas seeps from the hot underside of each leaning log.
    const p = log.a.map((v, i) => v + (log.b[i]! - v) * 0.52);
    return { center: [p[0]! * 0.62, p[1]! - 0.03, p[2]! * 0.62], radius: [0.075, 0.08, 0.075], fuel: 4.2, temperature: 750, unrest: 0.9, scale: 0.06 };
  });
  const emitters: FireSmokeEmitter[] = [
    { center: [0, 0.05, 0], radius: [0.25, 0.055, 0.25], fuel: 8, temperature: 900, velocity: [0, 0.7, 0], push: 5, unrest: 0.75, scale: 0.075 },
    ...seeps,
  ];
  const solver = await createFireSmokeSolver(gpu, { size: cells, cell, origin, solid, emitters,
    gas: { gravity: 7, swirl: 0.5, expansion: 2.4, burnRate: 9, flameLife: 0.085, mixing: 1, smokeYield: 0.4, smokeLife: 5 } });
  const half = cells.map((n) => n / 2) as [number, number, number];
  const medium = texture(gpu, { kind: '3d', size: half, format: 'rgba16float', usage: ['texture_binding', 'storage_binding'] });
  const lighting = await createVolumeLighting(gpu, { medium, origin, extent: cells.map((n) => n * cell) as unknown as Vec3,
    size: half, steps: 10, sunDirection: [-0.43, 0.68, -0.594], sky: [0.006, 0.010, 0.021] });

  const { size } = output;
  const fireScale = options.fireScale ?? 1;
  const fireSize = (s: readonly number[]): [number, number] => [Math.ceil(s[0]! * fireScale), Math.ceil(s[1]! * fireScale)];
  const hdr = { format: 'rgba16float' as const };
  const scene = target(gpu, { size, ...hdr, depth: true, msaa: !gpu.device.isCompatibilityMode, label: 'campfire-scene' });
  const depth = target(gpu, { size, format: 'r16float' });
  const focused = target(gpu, { size, ...hdr });
  const fire = target(gpu, { size: fireSize(size), ...hdr });
  const lit = target(gpu, { size, ...hdr });
  const glowing = target(gpu, { size, ...hdr });
  const graded = target(gpu, { size, format: 'rgba8unorm' });
  const lens = createBokehGatherDof(gpu, { size, focusDistance: 2.7, ...LENS });
  const smooth = createLumaEdgeAa(gpu);
  const bloom = createPyramidBloom(gpu, { size, intensity: 0.055, radius: 1.1 });

  const mesh = geometry(gpu, { buffers: [{ data: model.vertices, stride: 16, attributes: {
    point: 'snorm16x4', packed: { format: 'uint32', offset: 4 }, normal: { format: 'snorm8x4', offset: 8 }, baked: { format: 'unorm8x4', offset: 12 } } }],
    indices: model.indices });
  const { props } = model;
  const { lamp } = lighting;
  const depthState = { compare: 'less', write: true } as const;
  const shade = texture(gpu, { kind: '2d', size: [640, 80], format: 'rgba8unorm', usage: ['texture_binding', 'storage_binding'] });
  const around = sampler(gpu, { minFilter: 'linear', magFilter: 'linear', addressModeU: 'repeat', addressModeV: 'clamp-to-edge' });
  const cast = compute(gpu, shadeShader, { set: { props, lamp, shade } });
  const surface = draw(gpu, { shader: surfaceShader, geometry: mesh, cull: 'back', depth: depthState, set: { props, lamp } });
  const ground = draw(gpu, { shader: groundShader, vertices: 6 * 160 * 110, depth: depthState, set: { shade, around, lamp } });
  const needles = draw(gpu, { shader: needlesShader, vertices: 12, instances: 52000, depth: depthState, set: { shade, around, lamp } });
  const ferns = draw(gpu, { shader: fernsShader, vertices: 36, instances: 3400, depth: depthState, set: { shade, around, lamp } });
  const forest = draw(gpu, { shader: forestShader, vertices: 6 * 7 * 8 + 12 * 150, instances: 120, depth: depthState, set: { lamp } });
  const sky = draw(gpu, { shader: skyShader, vertices: 3, depth: { compare: 'always', write: false } });
  const sparks = storage(gpu, 32 * SPARKS, 'read-write');
  const flight = texture(gpu, { kind: '2d', size: [SPARKS, 2], format: 'rgba16float', usage: ['texture_binding', 'storage_binding'] });
  const fly = compute(gpu, sparksShader, { set: { sparks, flight, velocity: solver.velocity, samp: solver.sampler } });
  const streaks = draw(gpu, { shader: sparksDrawShader, vertices: 6, instances: SPARKS, blend: 'additive', depth: false, set: { flight } });
  const voxels = compute(gpu, solidShader, { set: { grid: solver.grid, props, solid } });
  const thicken = compute(gpu, mediumShader, { set: { gas: solver.gas, medium } });
  const march = effect(gpu, volumeShader, { set: { grid: solver.grid, box: lighting.box, gas: solver.gas, light: lighting.light, samp: solver.sampler } });
  const split = effect(gpu, depthShader);
  const composite = effect(gpu, compositeShader, { set: { samp: solver.sampler } });
  const finish = effect(gpu, finishShader, { set: { curve: filmicToneCurvesHableUniform({ whitePoint: 9 }) } });
  let first = true;
  let tick = 0;
  let hunger = 1;
  let burning = 0;

  return {
    solver,
    /** How hungrily it burns, 1 as designed. */
    set({ fuel }: { readonly fuel: number }) { hunger = fuel; },
    /** Advance the fire by `dt` seconds. Call before `encode`; call it several times to catch up. */
    step(frame: Frame, dt: number) {
      if (first) {
        frame.computePass((pass) => pass.dispatch(voxels, ...(cells.map((n) => Math.ceil(n / 4)) as [number, number, number])));
        first = false;
      }
      // Night air is never quite still, and wood gives off its gas in fits.
      const draught = campfireDraught(burning);
      solver.set({ gas: { wind: draught.wind }, emitters: emitters.map((e) => ({ ...e, fuel: (e.fuel ?? 0) * hunger * draught.fuel })) });
      burning += dt;
      solver.encode(frame, dt);
      fly.set({ grid: solver.grid, tick: { dt, seed: tick++, pad0: 0, pad1: 0 } });
      frame.computePass((pass) => pass.dispatch(fly, Math.ceil(SPARKS / 64)));
    },
    encode(frame: Frame, out: Target | Surface, time: number, view: CampfireView = CAMPFIRE_VIEW, exposure = 1.2) {
      const now = out.size;
      if (scene.size[0] !== now[0] || scene.size[1] !== now[1]) {
        for (const t of [scene, depth, focused, lit, glowing, graded]) t.resize(now);
        fire.resize(fireSize(now));
        lens.resize(now);
        bloom.resize(now);
      }
      const camera = campfireCamera(now, view, time, fireScale);
      frame.computePass((pass) => pass.dispatch(thicken, ...(half.map((n) => Math.ceil(n / 4)) as [number, number, number])));
      lighting.encode(frame);
      frame.computePass((pass) => pass.dispatch(cast, 80, 10));
      for (const d of [surface, ground, needles, ferns, forest, sky, streaks, march]) d.set({ camera });
      frame.pass({ target: scene, clear: [0, 0, 0, 40] }, (pass) => {
        for (const d of [sky, forest, ferns, ground, surface, needles]) pass.draw(d);
      });
      split.set({ scene });
      frame.pass(depth, split);
      const focus = Math.hypot(...camera.eye.map((v, i) => v - FOCUS[i]!));
      lens.set({ focusDistance: focus });
      lens.encode(frame, scene, depth, focused);
      march.set({ scene });
      frame.pass(fire, march);
      composite.set({ scene, focused, gas: fire, focus });
      frame.pass(lit, composite);
      streaks.set({ scene, lens: { focus, scale: bokehGatherDofScale({ size: [now[0], now[1]], ...LENS, focusDistance: focus }), limit: LENS.maxRadius, pad: 0 } });
      frame.pass({ target: lit, clear: false }, streaks);
      bloom.encode(frame, lit, glowing);
      finish.set({ image: glowing, finish: { size: [now[0], now[1]], exposure, seed: tick } });
      frame.pass(graded, finish);
      smooth.encode(frame, graded, out);
    },
    dispose() {
      for (const item of [solver, lighting, lens, bloom, smooth, surface, ground, needles, ferns, forest, sky, streaks, fly, cast, voxels, thicken, march, split, composite, finish]) item.dispose();
      for (const t of [solid, medium, shade, flight]) t.destroy();
      (sparks as { destroy?: () => void }).destroy?.();
      mesh.destroy();
      for (const t of [scene, depth, focused, fire, lit, glowing, graded]) (t as { destroy?: () => void }).destroy?.();
    },
  };
}
