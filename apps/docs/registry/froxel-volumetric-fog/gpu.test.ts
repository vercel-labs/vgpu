/**
 * The fog on a native adapter against the CPU reference (`reference.ts`):
 *   (a) every texel of slices 0, 7, 20, 40 and 63 of the integrated volume, for uniform fog with no
 *       shadow map, and for height fog under a tinted sun with a shadow map whose top-left quadrant is occluded
 *       (a quadrant, `shadow-fixture.wgsl`), the CPU taking the sun's light and the sky's from sky-view-lut's reference;
 *   (b) `froxelVolumetricFogSample` and `...Apply` at texel-centre screen points and random distances;
 *   (c) `froxelVolumetricFogShadowAt` against the reference's shadow test on the same map.
 * Tolerances: transmittance 3e-3 (the volume is rgba16float; 2.3e-3 measured); inscatter 1e-2 relative + 1e-6 (half
 * floats, and the sun's light and the sky's from the GPU's tables against the CPU's). Skipped with a
 * message when no native adapter can be acquired, failed in the CI GPU job. Prints the measured error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';

import { createSkyViewLut } from '../sky-view-lut/sky-view-lut';
import { referenceSky, skyAmbient, skySunLight, type Vec3 } from '../sky-view-lut/reference';
import {
  createFroxelVolumetricFog,
  froxelVolumetricFogMediumValue,
  froxelVolumetricFogShadowValue,
  froxelVolumetricFogUniform,
  froxelVolumetricFogGridValue,
  type FroxelVolumetricFog,
  type FroxelVolumetricFogCamera,
  type FroxelVolumetricFogMediumOptions,
} from './froxel-volumetric-fog';
import { fogColumn, rayOf, sampleColumn, shadowAt, type FogLight } from './reference';
import probeShader from './sample-probe.wgsl';
import fixtureShader from './shadow-fixture.wgsl';

type NodeGpu = Awaited<ReturnType<typeof init>>;

let gpu: NodeGpu | undefined;
let unavailable: string | undefined;

beforeAll(async () => {
  try {
    gpu = await init();
  } catch (error) {
    unavailable = error instanceof Error ? error.message : String(error);
  }
});

afterAll(() => {
  gpu?.dispose();
});

function gpuTest(name: string, body: (g: NodeGpu) => Promise<void>): void {
  it(name, async (context) => {
    if (!gpu && process.env.VGPU_DOCKER_TEST) throw new Error(`native WebGPU adapter unavailable in the GPU job (${unavailable ?? 'init() failed'})`);
    if (!gpu) {
      context.skip(`native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the GPU tests of this file were skipped, not run`);
      return;
    }
    await body(gpu);
  }, 120_000);
}

const deg = (d: number) => (d * Math.PI) / 180;
const MAP_SIZE = 64;
// An orthographic sun map looking down -y over [-30, 30] x [-30, 30] m, depth = (20 - y) / 40.
const VIEW_PROJECTION = [1 / 30, 0, 0, 0, 0, 0, -1 / 40, 0, 0, -1 / 30, 0, 0, 0, 0, 0.5, 1];

interface Scene {
  name: string;
  sun: Vec3;
  sunIlluminance: Vec3;
  medium: Partial<FroxelVolumetricFogMediumOptions>;
  shadowed: boolean;
  camera: FroxelVolumetricFogCamera;
}

const scenes: Scene[] = [
  {
    name: 'uniform fog, no shadow map',
    sun: [Math.cos(deg(12)), Math.sin(deg(12)), 0],
    sunIlluminance: [1, 1, 1],
    medium: { baseHeight: 100, falloff: 1e6 },
    shadowed: false,
    camera: { position: [0, 1.7, 0], forward: [1, 0.05, 0.1], up: [0, 1, 0], verticalFov: deg(50), aspect: 16 / 9 },
  },
  {
    name: 'height fog, tinted sun, a quadrant of the map occluded',
    sun: [0.3, 0.9, 0.3],
    sunIlluminance: [2, 1, 0.5],
    medium: { density: 0.05, baseHeight: 1, falloff: 6, anisotropy: 0.3, albedo: [0.8, 0.9, 1] },
    shadowed: true,
    camera: { position: [-2, 3, 5], forward: [0.2, -0.3, -1], up: [0, 1, 0], verticalFov: deg(60), aspect: 1.5 },
  },
];

function lightOf(scene: Scene): FogLight {
  const sky = referenceSky({ sunDirection: scene.sun, altitude: 2, sunIlluminance: scene.sunIlluminance });
  const depthAt = (x: number, y: number) => (x + 0.5 < MAP_SIZE / 2 && y + 0.5 < MAP_SIZE / 2 ? 0.4 : 1);
  return {
    sunDirection: sky.sunDirection,
    sunLight: skySunLight(sky),
    skyAmbient: skyAmbient(sky),
    shadow: scene.shadowed ? (p) => shadowAt(VIEW_PROJECTION, 0.002, MAP_SIZE, MAP_SIZE, depthAt, p) : () => 1,
  };
}

async function withFog(g: NodeGpu, scene: Scene, body: (fog: FroxelVolumetricFog, map: ReturnType<typeof target>) => Promise<void>): Promise<void> {
  const sky = await createSkyViewLut(g, { sunDirection: scene.sun, altitude: 2, sunIlluminance: scene.sunIlluminance });
  const map = target(g, { size: [MAP_SIZE, MAP_SIZE], format: 'r8unorm', depth: 'depth32float' });
  const fixture = effect(g, fixtureShader, { set: { fixture: { width: MAP_SIZE, _pad0: 0, _pad1: 0, _pad2: 0 } } });
  const fog = await createFroxelVolumetricFog(g, {
    sky,
    camera: scene.camera,
    medium: scene.medium,
    shadow: scene.shadowed ? { map, viewProjection: VIEW_PROJECTION } : undefined,
  });
  try {
    frame(g, (f) => {
      f.pass(map, fixture);
      sky.encode(f);
      fog.encode(f);
    });
    await g.settled();
    await body(fog, map);
  } finally {
    fog.dispose();
    fixture.dispose();
    sky.dispose();
    (map as unknown as { destroy?: () => void }).destroy?.();
  }
}

interface Measured {
  worstUse: number;
  worstRelative: number;
  largest: number;
  notFinite: number;
  count: number;
}
const fresh = (): Measured => ({ worstUse: 0, worstRelative: 0, largest: 0, notFinite: 0, count: 0 });

function accumulate(m: Measured, actual: number, wanted: number, relative: number, absolute: number): void {
  m.count++;
  if (!Number.isFinite(actual) || !Number.isFinite(wanted)) {
    m.notFinite++;
    return;
  }
  const error = Math.abs(actual - wanted);
  m.worstUse = Math.max(m.worstUse, error / (relative * Math.abs(wanted) + absolute));
  m.worstRelative = Math.max(m.worstRelative, error / Math.max(Math.abs(wanted), 1e-9));
  m.largest = Math.max(m.largest, Math.abs(wanted));
}

function report(name: string, m: Measured): void {
  console.info(`[froxel-volumetric-fog gpu] ${name}: worst relative = ${m.worstRelative.toExponential(2)}, tolerance use = ${m.worstUse.toFixed(3)}, largest ${m.largest.toPrecision(4)} (${m.count} values)`);
  expect(m.notFinite).toBe(0);
  expect(m.largest).toBeGreaterThan(0);
  expect(m.worstUse).toBeLessThanOrEqual(1);
}

interface ProbeCase {
  uv: [number, number];
  distance: number;
  point: Vec3;
  surface: Vec3;
}

async function probe(g: NodeGpu, fog: FroxelVolumetricFog, map: ReturnType<typeof target>, scene: Scene, mode: number, slice: number, cases: readonly ProbeCase[]): Promise<Float32Array> {
  const [w, h] = fog.size;
  const output = target(g, { size: mode === 0 ? [w, h] : [64, 1], format: 'rgba32float' });
  const pass = effect(g, probeShader, { label: 'froxel-volumetric-fog-probe' });
  try {
    const filler: ProbeCase = { uv: [0.5, 0.5], distance: 0, point: [0, 0, 0], surface: [0, 0, 0] };
    pass.set({
      batch: { cases: Array.from({ length: 64 }, (_, i) => cases[i] ?? cases[0] ?? filler).map((c) => ({ uv: c.uv, distance: c.distance, _pad0: 0, point: c.point, _pad1: 0, surface: c.surface, _pad2: 0 })) },
      probe: { mode, slice },
      grid: froxelVolumetricFogUniform(fog),
      shadow: froxelVolumetricFogShadowValue(scene.shadowed ? { viewProjection: VIEW_PROJECTION } : undefined),
      integrated: fog.integrated,
      samp: fog.sampler,
      map,
      compare: fog.shadowSampler,
    });
    pass.draw({ target: output });
    return await output.color.readFloats({ mipLevel: 0, region: 'all' });
  } finally {
    pass.dispose();
    (output as unknown as { destroy?: () => void }).destroy?.();
  }
}

const f32Grid = (fog: FroxelVolumetricFog) => {
  const v = froxelVolumetricFogUniform(fog);
  const r = (a: Vec3) => a.map(Math.fround) as Vec3;
  return { ...v, position: r(v.position), forward: r(v.forward), right: r(v.right), up: r(v.up), tanHalfFov: Math.fround(v.tanHalfFov), aspect: Math.fround(v.aspect) };
};

describe('the integrated volume against the reference', () => {
  for (const scene of scenes) {
    gpuTest(`every texel of five slices: ${scene.name}`, async (g) => {
      const light = lightOf(scene);
      const medium = froxelVolumetricFogMediumValue(scene.medium);
      await withFog(g, scene, async (fog, map) => {
        expect(froxelVolumetricFogUniform(fog)).toEqual(froxelVolumetricFogGridValue(scene.camera));
        const grid = f32Grid(fog);
        const [w, h] = fog.size;
        const columns = Array.from({ length: w * h }, (_, index) => fogColumn(grid, medium, light, rayOf(grid, [((index % w) + 0.5) / w, (Math.floor(index / w) + 0.5) / h])));
        const inscatter = fresh();
        const through = fresh();
        for (const slice of [0, 7, 20, 40, 63]) {
          const texels = await probe(g, fog, map, scene, 0, slice, []);
          columns.forEach((column, index) => {
            for (let c = 0; c < 3; c++) accumulate(inscatter, texels[index * 4 + c]!, column[slice]!.inscatter[c]!, 1e-2, 1e-6);
            accumulate(through, texels[index * 4 + 3]!, column[slice]!.transmittance, 3e-3, 1e-6);
          });
        }
        report(`${scene.name}: inscatter`, inscatter);
        report(`${scene.name}: transmittance`, through);
      });
    });
  }
});

describe('reading the volume and the shadow test', () => {
  gpuTest('froxelVolumetricFogSample, ...Apply and ...ShadowAt match the reference', async (g) => {
    const scene = scenes[1]!;
    const light = lightOf(scene);
    const medium = froxelVolumetricFogMediumValue(scene.medium);
    await withFog(g, scene, async (fog, map) => {
      const grid = f32Grid(fog);
      const [w, h] = fog.size;
      const cases: ProbeCase[] = Array.from({ length: 64 }, (_, i) => ({
        uv: [(((i * 11) % w) + 0.5) / w, (((i * 5) % h) + 0.5) / h] as [number, number],
        // The first few lie under the first slice (9.2 mm), where the read fades in.
        distance: i === 0 ? 0 : i < 4 ? 0.002 * i : 10 ** (-1 + (i / 63) * 3.3),
        point: [-30 + (60 * i) / 63, 0.5 * (i % 7), 3 * Math.sin(i)] as Vec3,
        surface: [0.2, 0.3, 0.1] as Vec3,
      }));
      const l = await probe(g, fog, map, scene, 1, 0, cases);
      const t = await probe(g, fog, map, scene, 2, 0, cases);
      const applied = await probe(g, fog, map, scene, 4, 0, cases);
      const lit = await probe(g, fog, map, scene, 3, 0, cases);
      expect(Array.from(l.subarray(0, 3))).toEqual([0, 0, 0]);
      expect(t[0]).toBe(1);
      const ml = fresh();
      const mt = fresh();
      const ma = fresh();
      const ms = fresh();
      cases.forEach((c, i) => {
        // The GPU's comparison filter blends with 8-bit fractions: 1/256 of a texel.
        accumulate(ms, lit[i * 4]!, light.shadow(c.point.map(Math.fround) as Vec3), 0, 4e-3);
        if (c.distance <= 0) return;
        const expected = sampleColumn(fogColumn(grid, medium, light, rayOf(grid, c.uv)), grid.maxDistance, Math.fround(c.distance));
        for (let k = 0; k < 3; k++) {
          accumulate(ml, l[i * 4 + k]!, expected.inscatter[k]!, 2e-2, 1e-6);
          accumulate(mt, t[i * 4 + k]!, expected.transmittance, 3e-3, 1e-6);
          accumulate(ma, applied[i * 4 + k]!, c.surface[k]! * expected.transmittance + expected.inscatter[k]!, 1e-2, 1e-6);
        }
      });
      report('sample inscatter', ml);
      report('sample transmittance', mt);
      report('apply', ma);
      report('shadow test', { ...ms, largest: Math.max(ms.largest, 1) });
    });
  });
});

describe('lifecycle', () => {
  gpuTest('a bad set changes nothing; encode and set after dispose throw', async (g) => {
    const scene = scenes[0]!;
    const sky = await createSkyViewLut(g, { sunDirection: scene.sun, altitude: 2 });
    const fog = await createFroxelVolumetricFog(g, { sky, camera: scene.camera });
    const before = froxelVolumetricFogUniform(fog);
    expect(() => fog.set({ camera: { ...scene.camera, position: [0, 5, 0] }, medium: { falloff: 0 } })).toThrow(/medium.falloff must be above 0/);
    expect(() => fog.set({ maxDistance: 80, shadow: { map: {} as never, viewProjection: VIEW_PROJECTION } })).toThrow(/shadow.map must be a target with a depth attachment/);
    expect(froxelVolumetricFogUniform(fog)).toEqual(before);
    fog.dispose();
    fog.dispose();
    expect(() => fog.set({ maxDistance: 80 })).toThrow(/after dispose/);
    expect(() => frame(g, (f) => fog.encode(f))).toThrow(/after dispose/);
    expect(() => froxelVolumetricFogUniform(fog)).toThrow(/after dispose/);
    sky.dispose();
  });

  gpuTest('the two passes cost (printed, not asserted)', async (g) => {
    const scene = scenes[0]!;
    const sky = await createSkyViewLut(g, { sunDirection: scene.sun, altitude: 2 });
    const fog = await createFroxelVolumetricFog(g, { sky, camera: scene.camera });
    try {
      frame(g, (f) => sky.encode(f));
      await g.settled();
      const times: number[] = [];
      for (let i = 0; i < 70; i++) {
        const start = performance.now();
        frame(g, (f) => fog.encode(f));
        await g.settled();
        if (i >= 10) times.push(performance.now() - start);
      }
      times.sort((a, b) => a - b);
      console.info(`[froxel-volumetric-fog gpu] inject and integrate of 64 x 36 x 64: median ${times[times.length >> 1]!.toFixed(3)} ms wall-clock over 60 frames (submit and wait included)`);
    } finally {
      fog.dispose();
      sky.dispose();
    }
  });
});
