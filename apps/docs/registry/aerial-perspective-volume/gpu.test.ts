/**
 * The volume on a native adapter against the CPU reference (`reference.ts`, written from the contract):
 *   (a) every texel of slices 0, 3, 7, 15, 23 and 31 of a 32^3 volume, for a camera 2 m above the sea
 *       looking at the horizon and one 1500 m up looking down, suns at 10, 2 and -3 degrees (the last
 *       tinted [2, 1, 0.5]), against
 *       `airColumn` for the same ray (the CPU gets the f32 camera the shader reads);
 *   (b) `aerialPerspectiveVolumeSample` at texel-centre screen points and random distances, against
 *       `sampleColumn`, and exactly no air at distance 0 or below;
 *   (c) `aerialPerspectiveVolumeScreen` undoes `aerialPerspectiveVolumeRay`; `...Apply` composites.
 * Tolerances: transmittance 2e-3 relative (the volume is rgba16float, 4.9e-4 per value), inscatter
 * 1e-2 relative + 1e-7 (half floats, and the GPU filters the sky's tables with fewer bits than the
 * CPU's exact bilinear). Skipped with a message when no native adapter can be acquired, failed in the
 * CI GPU job. Each run prints the measured error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';

import { createSkyViewLut } from '../sky-view-lut/sky-view-lut';
import { referenceSky, type Vec3 } from '../sky-view-lut/reference';
import {
  aerialPerspectiveVolumeUniform,
  aerialPerspectiveVolumeValue,
  createAerialPerspectiveVolume,
  type AerialPerspectiveVolume,
  type AerialPerspectiveVolumeCamera,
  type AerialPerspectiveVolumeValue,
} from './aerial-perspective-volume';
import { airColumn, rayOf, sampleColumn } from './reference';
import probeShader from './sample-probe.wgsl';

type NodeGpu = Awaited<ReturnType<typeof init>>;

const L_TOLERANCE = { relative: 1e-2, absolute: 1e-7 };
const T_TOLERANCE = { relative: 2e-3, absolute: 1e-6 };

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
    if (!gpu && process.env.VGPU_DOCKER_TEST) {
      throw new Error(`native WebGPU adapter unavailable in the GPU job (${unavailable ?? 'init() failed'})`);
    }
    if (!gpu) {
      context.skip(`native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the GPU tests of this file were skipped, not run`);
      return;
    }
    await body(gpu);
  }, 120_000);
}

const deg = (d: number) => (d * Math.PI) / 180;
const dir = (e: number, a: number): Vec3 => [Math.cos(deg(e)) * Math.cos(deg(a)), Math.sin(deg(e)), Math.cos(deg(e)) * Math.sin(deg(a))];
const f32Value = (v: AerialPerspectiveVolumeValue): AerialPerspectiveVolumeValue => ({
  ...v,
  forward: v.forward.map(Math.fround) as Vec3,
  right: v.right.map(Math.fround) as Vec3,
  up: v.up.map(Math.fround) as Vec3,
  tanHalfFov: Math.fround(v.tanHalfFov),
  aspect: Math.fround(v.aspect),
  maxDistance: Math.fround(v.maxDistance),
});

interface Scene {
  altitude: number;
  sun: number;
  camera: AerialPerspectiveVolumeCamera;
  sunIlluminance?: Vec3;
}

const scenes: Scene[] = [
  { altitude: 2, sun: 10, camera: { forward: dir(2, 40), up: [0, 1, 0], verticalFov: deg(40), aspect: 16 / 9 } },
  { altitude: 2, sun: 2, camera: { forward: dir(0, 200), up: [0, 1, 0], verticalFov: deg(40), aspect: 16 / 9 } },
  { altitude: 1500, sun: 10, camera: { forward: dir(-8, 60), up: [0, 1, 0], verticalFov: deg(50), aspect: 1.5 } },
  // The sun under the horizon seen from 1500 m (dip 1.2 degrees): the air near the camera is in the
  // planet's shadow. A tinted sun checks that the inscatter follows sunIlluminance per channel.
  { altitude: 1500, sun: -3, camera: { forward: dir(-5, 20), up: [0, 1, 0], verticalFov: deg(50), aspect: 1.5 }, sunIlluminance: [2, 1, 0.5] },
];

async function withVolume(g: NodeGpu, scene: Scene, body: (volume: AerialPerspectiveVolume) => Promise<void>): Promise<void> {
  const sky = await createSkyViewLut(g, { sunDirection: dir(scene.sun, 40), altitude: scene.altitude, sunIlluminance: scene.sunIlluminance ?? [1, 1, 1] });
  const volume = await createAerialPerspectiveVolume(g, { sky, camera: scene.camera });
  try {
    // The uniform the volume gives is the camera's own basis, built independently by aerialPerspectiveVolumeValue.
    expect(aerialPerspectiveVolumeUniform(volume)).toEqual(aerialPerspectiveVolumeValue(scene.camera));
    frame(g, (f) => {
      sky.encode(f);
      volume.encode(f);
    });
    await g.settled();
    await body(volume);
  } finally {
    volume.dispose();
    sky.dispose();
  }
}

interface Measured {
  worstUse: number;
  worstRelative: number;
  largest: number;
  notFinite: number;
  count: number;
  worstAt?: string;
}
const fresh = (): Measured => ({ worstUse: 0, worstRelative: 0, largest: 0, notFinite: 0, count: 0 });

function accumulate(m: Measured, actual: number, wanted: number, tolerance: { relative: number; absolute: number }, where = ''): void {
  m.count++;
  if (!Number.isFinite(actual) || !Number.isFinite(wanted)) {
    m.notFinite++;
    return;
  }
  const error = Math.abs(actual - wanted);
  const use = error / (tolerance.relative * Math.abs(wanted) + tolerance.absolute);
  if (use > m.worstUse) m.worstAt = `${where} gpu ${actual.toPrecision(5)} cpu ${wanted.toPrecision(5)}`;
  m.worstUse = Math.max(m.worstUse, use);
  m.worstRelative = Math.max(m.worstRelative, error / Math.max(Math.abs(wanted), 1e-9));
  m.largest = Math.max(m.largest, Math.abs(wanted));
}

function report(name: string, m: Measured): void {
  console.info(`[aerial-perspective-volume gpu] ${name}: worst relative = ${m.worstRelative.toExponential(2)}, tolerance use = ${m.worstUse.toFixed(3)}, largest ${m.largest.toPrecision(4)} (${m.count} values); worst at ${m.worstAt}`);
  expect(m.notFinite).toBe(0);
  expect(m.largest).toBeGreaterThan(0);
  expect(m.worstUse).toBeLessThanOrEqual(1);
}

interface ProbeCase {
  uv: [number, number];
  distance: number;
  surface: Vec3;
}

async function probe(g: NodeGpu, volume: AerialPerspectiveVolume, mode: number, slice: number, cases: readonly ProbeCase[]): Promise<Float32Array> {
  const [w, h] = volume.size;
  const size: [number, number] = mode <= 1 ? [w, h] : [64, 1];
  const output = target(g, { size, format: 'rgba32float' });
  const pass = effect(g, probeShader, { label: 'aerial-perspective-volume-probe' });
  try {
    const padded = Array.from({ length: 64 }, (_, i) => cases[i] ?? cases[0] ?? { uv: [0.5, 0.5], distance: 0, surface: [0, 0, 0] });
    pass.set({
      batch: { cases: padded.map((c) => ({ uv: c.uv, distance: c.distance, _pad0: 0, surface: c.surface, _pad1: 0 })) },
      probe: { mode, slice },
      volume: aerialPerspectiveVolumeUniform(volume),
      inscatter: volume.inscatter,
      transmittance: volume.transmittance,
      samp: volume.sampler,
    });
    pass.draw({ target: output });
    return await output.color.readFloats({ mipLevel: 0, region: 'all' });
  } finally {
    pass.dispose();
    (output as unknown as { destroy?: () => void }).destroy?.();
  }
}

describe('the volume against the reference', () => {
  gpuTest('every texel of six slices, four scenes', async (g) => {
    const inscatter = fresh();
    const transmittance = fresh();
    for (const scene of scenes) {
      const reference = referenceSky({ sunDirection: dir(scene.sun, 40), altitude: scene.altitude, sunIlluminance: scene.sunIlluminance ?? [1, 1, 1] });
      await withVolume(g, scene, async (volume) => {
        const value = f32Value(aerialPerspectiveVolumeUniform(volume));
        const [w, h, d] = volume.size;
        const columns = Array.from({ length: w * h }, (_, index) => {
          const uv: [number, number] = [((index % w) + 0.5) / w, (Math.floor(index / w) + 0.5) / h];
          return airColumn(reference, rayOf(value, uv), value.maxDistance, d);
        });
        for (const slice of [0, 3, 7, 15, 23, 31]) {
          const l = await probe(g, volume, 0, slice, []);
          const t = await probe(g, volume, 1, slice, []);
          columns.forEach((column, index) => {
            for (let c = 0; c < 3; c++) {
              const where = `alt ${scene.altitude} sun ${scene.sun} texel ${index % w},${Math.floor(index / w)} slice ${slice} ch ${c} ray.y ${rayOf(value, [((index % w) + 0.5) / w, (Math.floor(index / w) + 0.5) / h])[1].toExponential(3)}`;
              accumulate(inscatter, l[index * 4 + c]!, column[slice]!.inscatter[c]!, L_TOLERANCE, where);
              accumulate(transmittance, t[index * 4 + c]!, column[slice]!.transmittance[c]!, T_TOLERANCE);
            }
          });
        }
      });
    }
    report('volume inscatter', inscatter);
    report('volume transmittance', transmittance);
  });
});

describe('reading the volume', () => {
  gpuTest('aerialPerspectiveVolumeSample matches sampleColumn; no air at distance 0 or below', async (g) => {
    const scene = scenes[0]!;
    const reference = referenceSky({ sunDirection: dir(scene.sun, 40), altitude: scene.altitude, sunIlluminance: scene.sunIlluminance ?? [1, 1, 1] });
    await withVolume(g, scene, async (volume) => {
      const value = f32Value(aerialPerspectiveVolumeUniform(volume));
      const [w, h, d] = volume.size;
      // Texel-centre screen points, so only the slice axis interpolates; distances from 1 m to beyond the volume.
      const cases: ProbeCase[] = Array.from({ length: 64 }, (_, i) => ({
        uv: [((i * 7) % w + 0.5) / w, ((i * 3) % h + 0.5) / h] as [number, number],
        distance: i === 0 ? 0 : i === 1 ? -5 : 10 ** (i / 63 * 5.2),
        surface: [0.1, 0.2, 0.3] as Vec3,
      }));
      const l = await probe(g, volume, 2, 0, cases);
      const t = await probe(g, volume, 3, 0, cases);
      const composite = await probe(g, volume, 5, 0, cases);
      expect(Array.from(l.subarray(0, 3))).toEqual([0, 0, 0]);
      expect(Array.from(t.subarray(4, 7))).toEqual([1, 1, 1]);
      const inscatter = fresh();
      const transmittance = fresh();
      const applied = fresh();
      cases.forEach((c, i) => {
        if (c.distance <= 0) return;
        const expected = sampleColumn(airColumn(reference, rayOf(value, c.uv), value.maxDistance, d), value.maxDistance, Math.fround(c.distance));
        for (let k = 0; k < 3; k++) {
          // The GPU interpolates the slice axis with 8-bit fractions: allow 1/256 of the step between slices.
          accumulate(inscatter, l[i * 4 + k]!, expected.inscatter[k]!, { relative: 2e-2, absolute: 1e-7 });
          accumulate(transmittance, t[i * 4 + k]!, expected.transmittance[k]!, { relative: 3e-3, absolute: 1e-6 });
          accumulate(applied, composite[i * 4 + k]!, c.surface[k]! * expected.transmittance[k]! + expected.inscatter[k]!, { relative: 1e-2, absolute: 1e-6 });
        }
      });
      report('sample inscatter', inscatter);
      report('sample transmittance', transmittance);
      report('apply', applied);
    });
  });

  gpuTest('aerialPerspectiveVolumeScreen undoes aerialPerspectiveVolumeRay', async (g) => {
    await withVolume(g, scenes[2]!, async (volume) => {
      const cases: ProbeCase[] = Array.from({ length: 64 }, (_, i) => ({ uv: [(i % 8 + 0.5) / 8, (Math.floor(i / 8) + 0.5) / 8], distance: 1, surface: [0, 0, 0] }));
      const out = await probe(g, volume, 4, 0, cases);
      cases.forEach((c, i) => {
        expect(Math.abs(out[i * 4]! - c.uv[0])).toBeLessThan(1e-5);
        expect(Math.abs(out[i * 4 + 1]! - c.uv[1])).toBeLessThan(1e-5);
      });
    });
  });
});

describe('lifecycle', () => {
  gpuTest('a bad set changes nothing; encode and set after dispose throw', async (g) => {
    const scene = scenes[0]!;
    const sky = await createSkyViewLut(g, { sunDirection: dir(scene.sun, 40), altitude: scene.altitude });
    const volume = await createAerialPerspectiveVolume(g, { sky, camera: scene.camera });
    const before = aerialPerspectiveVolumeUniform(volume);
    expect(() => volume.set({ camera: { ...scene.camera, verticalFov: 4 } })).toThrow(/camera.verticalFov must be between 0 and pi/);
    expect(() => volume.set({ camera: { ...scene.camera, forward: [0, 3, 0] }, maxDistance: -1 })).toThrow(RangeError);
    expect(aerialPerspectiveVolumeUniform(volume)).toEqual(before);
    volume.dispose();
    volume.dispose(); // twice is allowed
    expect(() => volume.set({ maxDistance: 1000 })).toThrow(/after dispose/);
    expect(() => frame(g, (f) => volume.encode(f))).toThrow(/after dispose/);
    expect(() => aerialPerspectiveVolumeUniform(volume)).toThrow(/after dispose/);
    sky.dispose();
  });

  gpuTest('the pass costs (printed, not asserted)', async (g) => {
    const scene = scenes[0]!;
    const sky = await createSkyViewLut(g, { sunDirection: dir(scene.sun, 40), altitude: scene.altitude });
    const volume = await createAerialPerspectiveVolume(g, { sky, camera: scene.camera });
    try {
      frame(g, (f) => sky.encode(f));
      await g.settled();
      const times: number[] = [];
      for (let i = 0; i < 70; i++) {
        const start = performance.now();
        frame(g, (f) => volume.encode(f));
        await g.settled();
        if (i >= 10) times.push(performance.now() - start);
      }
      times.sort((a, b) => a - b);
      console.info(`[aerial-perspective-volume gpu] pass of a 32^3 volume: median ${times[times.length >> 1]!.toFixed(3)} ms wall-clock over 60 frames (submit and wait included)`);
    } finally {
      volume.dispose();
      sky.dispose();
    }
  });
});
