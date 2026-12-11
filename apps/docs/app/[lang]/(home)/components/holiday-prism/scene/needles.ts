/**
 * Grows the trees' needles on the device. The download describes each tree by
 * its sprays (a drooping spine, how densely it is needled, and the light its
 * needles caught at each end), which is a small fraction of the size of the
 * needles themselves. This follows the same recipe as `add_spray` in
 * scripts/snow-globe/build-scene.py, with its own random numbers, so the trees
 * match the baked ones in shape and density but not needle for needle.
 */

export interface NeedleSource {
  readonly sprayCount: number;
  readonly sprayStride: number;
  readonly sprayLengthRange: number;
  readonly needleLengthRange: number;
  readonly needleWidthRange: number;
  readonly positionMin: readonly [number, number, number];
  readonly positionSize: readonly [number, number, number];
  readonly positionSteps: readonly [number, number, number];
  readonly light: {
    readonly lumaLevels: number;
    readonly chromaStep: readonly [number, number];
    readonly chromaCenter: readonly [
      readonly [number, number],
      readonly [number, number],
    ];
  };
}

/** Bytes per needle instance: base + half-width, tip, color, day light, night light. */
export const NEEDLE_STRIDE = 28;

type Vec3 = [number, number, number];

/** Small seeded generator (mulberry32), so every visit grows identical trees. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalize(v: Vec3): Vec3 {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function growNeedles(
  sprays: Uint8Array,
  source: NeedleSource,
): { data: Uint8Array<ArrayBuffer>; count: number } {
  const input = new DataView(
    sprays.buffer,
    sprays.byteOffset,
    sprays.byteLength,
  );
  const { positionMin: min, positionSize: size, positionSteps: steps } = source;
  const { lumaLevels, chromaStep, chromaCenter } = source.light;
  const blended = [0, 0, 0, 0, 0, 0, 0, 0];
  const ends = new Array<number>(16).fill(0);

  let capacity = 0;
  for (let spray = 0; spray < source.sprayCount; spray++) {
    const at = spray * source.sprayStride;
    capacity += sprays[at + 11] * sprays[at + 12] + 1;
  }
  const data = new Uint8Array(capacity * NEEDLE_STRIDE);
  const output = new DataView(data.buffer);
  let count = 0;

  const points: Vec3[] = [];
  for (let spray = 0; spray < source.sprayCount; spray++) {
    const at = spray * source.sprayStride;
    const origin: Vec3 = [
      min[0] + (input.getUint16(at, true) / 65535) * size[0],
      min[1] + (input.getUint16(at + 2, true) / 65535) * size[1],
      min[2] + (input.getUint16(at + 4, true) / 65535) * size[2],
    ];
    // Octahedral heading; sprays never point down, so no fold is needed.
    const hx = input.getInt8(at + 6) / 127;
    const hy = input.getInt8(at + 7) / 127;
    const heading = normalize([hx, hy, 1 - Math.abs(hx) - Math.abs(hy)]);
    const length =
      (input.getUint16(at + 8, true) / 65535) * source.sprayLengthRange;
    const droop = sprays[at + 10] / 255;
    const segments = sprays[at + 11];
    const ring = sprays[at + 12];
    const needleLength =
      (input.getUint16(at + 14, true) / 65535) * source.needleLengthRange;
    const halfWidth = input.getUint16(at + 16, true);
    const next = random(spray + 1);
    // Light at the base, then at the tip: day, a spare, night and fire, twice.
    for (let end = 0; end < 4; end++) {
      decodeLight(
        sprays,
        at + 24 + end * 4,
        ends,
        end * 4,
        lumaLevels,
        chromaStep[end % 2],
        chromaCenter[end % 2],
      );
    }

    points.length = 0;
    for (let step = 0; step <= segments; step++) {
      const s = step / segments;
      const sag =
        -droop * length * s ** 1.5 + 0.72 * length * Math.max(0, s - 0.72) ** 2;
      points.push([
        origin[0] + heading[0] * length * s,
        origin[1] + heading[1] * length * s,
        origin[2] + heading[2] * length * s + sag,
      ]);
    }

    const emit = (
      base: Vec3,
      direction: Vec3,
      reach: number,
      along: number,
    ) => {
      const out = count * NEEDLE_STRIDE;
      for (let axis = 0; axis < 3; axis++) {
        const tip = base[axis] + direction[axis] * reach;
        output.setUint16(
          out + axis * 2,
          quantize(base[axis], min[axis], size[axis], steps[axis]),
          true,
        );
        output.setUint16(
          out + 8 + axis * 2,
          quantize(tip, min[axis], size[axis], steps[axis]),
          true,
        );
      }
      output.setUint16(out + 6, halfWidth, true);
      // Color, then light blended between the spray's base and tip, in the
      // square-root encoding the shader expects.
      for (let channel = 0; channel < 4; channel++) {
        data[out + 16 + channel] = sprays[at + 20 + channel];
      }
      for (let channel = 0; channel < 8; channel++) {
        const from = (ends[channel] / 255) ** 2;
        const to = (ends[8 + channel] / 255) ** 2;
        blended[channel] = Math.sqrt(from + (to - from) * along) * 255;
      }
      // Day light, then night light with the fire channel after it, stored the
      // way the mesh stores them.
      encodeLight(
        data,
        out + 20,
        blended[0],
        blended[1],
        blended[2],
        lumaLevels,
        chromaStep[0],
        chromaCenter[0],
      );
      data[out + 27] = Math.round((blended[7] / 255) * lumaLevels);
      encodeLight(
        data,
        out + 24,
        blended[4],
        blended[5],
        blended[6],
        lumaLevels,
        chromaStep[1],
        chromaCenter[1],
      );
      count++;
    };

    for (let step = 1; step <= segments; step++) {
      const s = step / segments;
      const from = points[step - 1];
      const to = points[step];
      const forward = normalize([
        to[0] - from[0],
        to[1] - from[1],
        to[2] - from[2],
      ]);
      let side = cross(forward, [0, 0, 1]);
      side =
        Math.hypot(side[0], side[1], side[2]) > 1e-4
          ? normalize(side)
          : [1, 0, 0];
      const up = cross(side, forward);
      for (let index = 0; index < ring; index++) {
        const around = (Math.PI * 2 * (index + next())) / ring;
        const cos = Math.cos(around);
        const sin = Math.sin(around);
        const direction = normalize([
          forward[0] * 0.75 + side[0] * cos + up[0] * sin,
          forward[1] * 0.75 + side[1] * cos + up[1] * sin,
          forward[2] * 0.75 + side[2] * cos + up[2] * sin,
        ]);
        const back = next();
        const base: Vec3 = [
          to[0] + (from[0] - to[0]) * back,
          to[1] + (from[1] - to[1]) * back,
          to[2] + (from[2] - to[2]) * back,
        ];
        const reach = needleLength * (1.05 - 0.45 * s) * (0.8 + 0.35 * next());
        emit(base, direction, reach, (step - back) / segments);
      }
    }
    const last = points[segments];
    const before = points[segments - 1];
    emit(
      last,
      normalize([
        last[0] - before[0],
        last[1] - before[1],
        last[2] - before[2],
      ]),
      needleLength * 0.7,
      1,
    );
  }
  return { data, count };
}

function quantize(
  value: number,
  min: number,
  size: number,
  steps: number,
): number {
  return Math.max(
    0,
    Math.min(65535, Math.round(((value - min) / size) * steps)),
  );
}

/**
 * Stores red, green and blue as brightness and two color differences. Keep in
 * sync with decodeLight in scene.wgsl and scripts/snow-globe/pack-mesh.mjs.
 */
function encodeLight(
  data: Uint8Array,
  at: number,
  red: number,
  green: number,
  blue: number,
  lumaLevels: number,
  chromaStep: number,
  center: readonly [number, number],
): void {
  data[at] = Math.round(((red + 2 * green + blue) / 4 / 255) * lumaLevels);
  data[at + 1] = 128 + Math.round(((red - blue) / 2 - center[0]) / chromaStep);
  data[at + 2] =
    128 + Math.round(((2 * green - red - blue) / 4 - center[1]) / chromaStep);
}

/** The reverse of encodeLight, with the fourth byte read as a brightness level. */
function decodeLight(
  data: Uint8Array,
  at: number,
  out: number[],
  to: number,
  lumaLevels: number,
  chromaStep: number,
  center: readonly [number, number],
): void {
  const luma = (data[at] / lumaLevels) * 255;
  const warm = (data[at + 1] - 128) * chromaStep + center[0];
  const green = (data[at + 2] - 128) * chromaStep + center[1];
  out[to] = Math.max(0, luma - green + warm);
  out[to + 1] = Math.max(0, luma + green);
  out[to + 2] = Math.max(0, luma - green - warm);
  out[to + 3] = (data[at + 3] / lumaLevels) * 255;
}
