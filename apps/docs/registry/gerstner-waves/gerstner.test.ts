import { describe, expect, it } from 'vitest';

import {
  DEFAULT_WAVES,
  gerstnerHeightAt,
  gerstnerUniform,
  prepareGerstner,
  sampleGerstner,
  sampleGerstnerPrepared,
  type GerstnerOptions,
} from './gerstner';

const sampleTimes = [0, 0.37, 1.5, 12.25];
const samplePoints: [number, number][] = [
  [0, 0],
  [3.2, -7.5],
  [-12.75, 4.1],
  [19.9, 19.9],
];

describe('sampleGerstner', () => {
  it('is a flat surface at zero steepness', () => {
    const flat: GerstnerOptions = {
      waves: DEFAULT_WAVES.map((wave) => ({ ...wave, steepness: 0 })),
    };
    for (const time of sampleTimes) {
      for (const [x, z] of samplePoints) {
        const { position, normal } = sampleGerstner(flat, x, z, time);
        expect(position[0]).toBeCloseTo(x, 12);
        expect(position[1]).toBeCloseTo(0, 12);
        expect(position[2]).toBeCloseTo(z, 12);
        expect(normal[0]).toBeCloseTo(0, 12);
        expect(normal[1]).toBeCloseTo(1, 12);
        expect(normal[2]).toBeCloseTo(0, 12);
      }
    }
  });

  it('matches the equations for one wave by hand', () => {
    const wavelength = 10;
    const steepness = 0.5;
    const k = (2 * Math.PI) / wavelength;
    const w = Math.sqrt(9.81 * k);
    const amplitude = steepness / k;
    const [x, z, time] = [2, 3, 0.8];
    const theta = k * x - w * time; // direction (1, 0)
    const { position } = sampleGerstner({ waves: [{ direction: [1, 0], wavelength, steepness }] }, x, z, time);
    expect(position[0]).toBeCloseTo(x - amplitude * Math.sin(theta), 12);
    expect(position[1]).toBeCloseTo(amplitude * Math.cos(theta), 12);
    expect(position[2]).toBeCloseTo(z, 12);
  });

  it('returns unit normals that point up for a sub-critical sea', () => {
    for (const time of sampleTimes) {
      for (const [x, z] of samplePoints) {
        const { normal } = sampleGerstner({ waves: DEFAULT_WAVES }, x, z, time);
        expect(Math.hypot(...normal)).toBeCloseTo(1, 12);
        expect(normal[1]).toBeGreaterThan(0);
      }
    }
  });

  it('has an analytic normal equal to the finite-difference normal within 1e-3', () => {
    const options: GerstnerOptions = { waves: DEFAULT_WAVES };
    // The surface is parametrised by the rest position, so differentiate with respect to it.
    const h = 1e-5;
    for (const time of sampleTimes) {
      for (const [x, z] of samplePoints) {
        const xp = sampleGerstner(options, x + h, z, time).position;
        const xm = sampleGerstner(options, x - h, z, time).position;
        const zp = sampleGerstner(options, x, z + h, time).position;
        const zm = sampleGerstner(options, x, z - h, time).position;
        const dx = [0, 1, 2].map((i) => (xp[i]! - xm[i]!) / (2 * h));
        const dz = [0, 1, 2].map((i) => (zp[i]! - zm[i]!) / (2 * h));
        const cross = [
          dz[1]! * dx[2]! - dz[2]! * dx[1]!,
          dz[2]! * dx[0]! - dz[0]! * dx[2]!,
          dz[0]! * dx[1]! - dz[1]! * dx[0]!,
        ];
        const length = Math.hypot(...(cross as [number, number, number]));
        const numeric = cross.map((value) => value / length);
        const { normal } = sampleGerstner(options, x, z, time);
        for (let i = 0; i < 3; i++) expect(Math.abs(normal[i]! - numeric[i]!)).toBeLessThan(1e-3);
      }
    }
  });

  it('repeats after one period of a single wave', () => {
    const wavelength = 12;
    const gravity = 9.81;
    const options: GerstnerOptions = {
      waves: [{ direction: [3, 4], wavelength, steepness: 0.7 }], // normalized to (0.6, 0.8)
      gravity,
    };
    const k = (2 * Math.PI) / wavelength;
    const period = (2 * Math.PI) / Math.sqrt(gravity * k);
    for (const [x, z] of samplePoints) {
      const start = sampleGerstner(options, x, z, 0.9);
      const later = sampleGerstner(options, x, z, 0.9 + period);
      for (let i = 0; i < 3; i++) {
        expect(later.position[i]).toBeCloseTo(start.position[i]!, 9);
        expect(later.normal[i]).toBeCloseTo(start.normal[i]!, 9);
      }
      // One wavelength along the travel direction is the spatial period: same displacement.
      const shifted = sampleGerstner(options, x + 0.6 * wavelength, z + 0.8 * wavelength, 0.9);
      expect(shifted.position[1]).toBeCloseTo(start.position[1]!, 9);
      expect(shifted.position[0] - (x + 0.6 * wavelength)).toBeCloseTo(start.position[0] - x, 9);
      expect(shifted.position[2] - (z + 0.8 * wavelength)).toBeCloseTo(start.position[2] - z, 9);
    }
  });

  it('moves the pattern in the travel direction as time advances', () => {
    // At th = 0 the crest sits at p0 = w * t / k along D. A crest height of A at that point.
    const wavelength = 10;
    const options: GerstnerOptions = { waves: [{ direction: [1, 0], wavelength, steepness: 0.4 }] };
    const k = (2 * Math.PI) / wavelength;
    const w = Math.sqrt(9.81 * k);
    const time = 1.3;
    const crestX = (w * time) / k;
    const { position } = sampleGerstner(options, crestX, 0, time);
    expect(position[1]).toBeCloseTo(0.4 / k, 12);
  });

  it('gives the same result prepared once as through sampleGerstner', () => {
    const options: GerstnerOptions = { waves: DEFAULT_WAVES, gravity: 5.5 };
    const prepared = prepareGerstner(options);
    for (const time of sampleTimes) {
      for (const [x, z] of samplePoints) {
        expect(sampleGerstnerPrepared(prepared, x, z, time)).toEqual(sampleGerstner(options, x, z, time));
      }
    }
    expect(() => prepareGerstner({ waves: Array.from({ length: 9 }, () => DEFAULT_WAVES[0]!) })).toThrow(/at most 8/);
  });

  it('rejects more than 8 waves, zero directions and non-positive wavelengths', () => {
    const wave = DEFAULT_WAVES[0]!;
    expect(() => sampleGerstner({ waves: Array.from({ length: 9 }, () => wave) }, 0, 0, 0)).toThrow(/at most 8/);
    expect(() => gerstnerUniform({ waves: Array.from({ length: 9 }, () => wave) })).toThrow(/at most 8/);
    expect(() => sampleGerstner({ waves: [{ ...wave, direction: [0, 0] }] }, 0, 0, 0)).toThrow(/direction/);
    expect(() => sampleGerstner({ waves: [{ ...wave, wavelength: 0 }] }, 0, 0, 0)).toThrow(/wavelength/);
  });
});

describe('gerstnerHeightAt', () => {
  it('returns the height of the surface at a world point that lies on it (default waves)', () => {
    const prepared = prepareGerstner({ waves: DEFAULT_WAVES });
    let maxHeight = 0;
    let checked = 0;
    for (const time of sampleTimes) {
      for (let i = -5; i <= 5; i++) {
        for (let j = -5; j <= 5; j++) {
          const { position } = sampleGerstnerPrepared(prepared, i * 3.7, j * 3.1, time);
          const height = gerstnerHeightAt(prepared, position[0], position[2], time);
          expect(Math.abs(height - position[1])).toBeLessThan(1e-3);
          maxHeight = Math.max(maxHeight, Math.abs(position[1]));
          checked++;
        }
      }
    }
    expect(checked).toBe(sampleTimes.length * 121);
    // Guard against a vacuous pass: the surface really is off the plane.
    expect(maxHeight).toBeGreaterThan(0.5);
  });

  it('is not the height at the rest position: the naive lookup is off where the sea is steep', () => {
    const prepared = prepareGerstner({ waves: DEFAULT_WAVES });
    let naiveError = 0;
    for (let i = -5; i <= 5; i++) {
      const { position } = sampleGerstnerPrepared(prepared, i * 3.7, 2, 1.5);
      const naive = sampleGerstnerPrepared(prepared, position[0], position[2], 1.5).position[1];
      naiveError = Math.max(naiveError, Math.abs(naive - position[1]));
    }
    expect(naiveError).toBeGreaterThan(0.05);
  });

  it('equals the height at the point itself on a flat sea, and honours the iteration count', () => {
    const flat = prepareGerstner({ waves: DEFAULT_WAVES.map((wave) => ({ ...wave, steepness: 0 })) });
    expect(gerstnerHeightAt(flat, 3, 4, 1)).toBeCloseTo(0, 12);
    const prepared = prepareGerstner({ waves: DEFAULT_WAVES });
    const { position } = sampleGerstnerPrepared(prepared, 7.3, -2.2, 0.37);
    const one = Math.abs(gerstnerHeightAt(prepared, position[0], position[2], 0.37, 0) - position[1]);
    const many = Math.abs(gerstnerHeightAt(prepared, position[0], position[2], 0.37, 12) - position[1]);
    expect(many).toBeLessThan(one);
    expect(many).toBeLessThan(1e-6);
  });
});

describe('DEFAULT_WAVES', () => {
  it('has four waves whose steepness sums to 0.8', () => {
    expect(DEFAULT_WAVES).toHaveLength(4);
    const sum = DEFAULT_WAVES.reduce((total, wave) => total + wave.steepness, 0);
    expect(sum).toBeCloseTo(0.8, 12);
  });
});

describe('gerstnerUniform', () => {
  it('normalizes directions, pads to 8 waves and records count and gravity', () => {
    const value = gerstnerUniform({
      waves: [
        { direction: [3, 4], wavelength: 9, steepness: 0.25 },
        { direction: [0, -2], wavelength: 4, steepness: 0.5 },
      ],
      gravity: 3.7,
    });
    expect(value.count).toBe(2);
    expect(value.gravity).toBe(3.7);
    expect(value.waves).toHaveLength(8);
    expect(value.waves[0]).toEqual({ direction: [0.6, 0.8], wavelength: 9, steepness: 0.25 });
    expect(value.waves[1]).toEqual({ direction: [0, -1], wavelength: 4, steepness: 0.5 });
    for (const padding of value.waves.slice(2)) {
      expect(padding.steepness).toBe(0);
      expect(padding.wavelength).toBeGreaterThan(0);
    }
  });

  it('defaults gravity to 9.81', () => {
    expect(gerstnerUniform({ waves: DEFAULT_WAVES }).gravity).toBe(9.81);
  });
});
