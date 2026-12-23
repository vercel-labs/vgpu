import { pcgHashCpu, pcgHashToUnitCpu } from '../../pcg-hash/pcg-hash';

export type Vec3 = readonly [number, number, number];
export type Quat = readonly [number, number, number, number];

/** What a body is made of. passes/solids.wgsl gives each its look. */
export const MATERIAL = { ground: 0, ball: 1, torch: 2, stone: 3, slab: 4, grass: 5, timber: 6, pine: 7 } as const;
/** Half extents of a torch, in metres. */
export const TORCH: Vec3 = [0.1, 0.42, 0.1];
/** Half extents of the trunk of a pine one metre tall, which is all the physics knows of it. */
export const PINE: Vec3 = [0.09, 0.5, 0.09];

/** A loose box, or a sphere when `radius` is set. Metres, seconds, and density relative to stone. */
export interface Body {
  readonly at: Vec3;
  readonly turn?: Quat;
  readonly half: Vec3;
  readonly radius?: number;
  /** 0 never moves. Default 1. */
  readonly density?: number;
  readonly friction?: number;
  readonly bounce?: number;
  readonly asleep?: boolean;
  // Only the renderer reads what follows.
  readonly material: number;
  /** 0 to 1 picks the shade. The whole part is how much moss grows on it, 0 to 7. */
  readonly tint?: number;
  readonly bevel?: number;
  /** How far the +z face falls back per metre of height: the stones of an arch. */
  readonly lean?: number;
  /** How much brighter a torch burns than most. */
  readonly bright?: number;
}

/** A turn about the vertical, in radians. */
export const spin = (yaw: number): Quat => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];

/** Numbers from 0 to 1, the same ones for the same seed. */
export function random(seed: number): () => number {
  const start = pcgHashCpu(seed);
  let index = 0;
  return () => pcgHashToUnitCpu(pcgHashCpu((start + index++) >>> 0));
}

/** The box around each body where it is now, eight numbers each, for `refit-bvh`. `poses` has position, one unused, rotation. */
export function boundBodies(bodies: readonly Body[], poses: Float32Array, out = new Float32Array(8 * bodies.length)): Float32Array<ArrayBuffer> {
  bodies.forEach(({ half: [hx, hy, hz], radius }, i) => {
    const o = 8 * i, px = poses[o]!, py = poses[o + 1]!, pz = poses[o + 2]!, x = poses[o + 4]!, y = poses[o + 5]!, z = poses[o + 6]!, w = poses[o + 7]!, { abs } = Math;
    const ex = radius ?? abs(1 - 2 * (y * y + z * z)) * hx + abs(2 * (x * y - w * z)) * hy + abs(2 * (x * z + w * y)) * hz;
    const ey = radius ?? abs(2 * (x * y + w * z)) * hx + abs(1 - 2 * (x * x + z * z)) * hy + abs(2 * (y * z - w * x)) * hz;
    const ez = radius ?? abs(2 * (x * z - w * y)) * hx + abs(2 * (y * z + w * x)) * hy + abs(1 - 2 * (x * x + y * y)) * hz;
    out[o] = px - ex; out[o + 1] = py - ey; out[o + 2] = pz - ez;
    out[o + 4] = px + ex; out[o + 5] = py + ey; out[o + 6] = pz + ez;
  });
  // The ground is not in the tree: rays meet it as a plane.
  out.set([1, 1, 1, 0, -1, -1, -1, 0]);
  return out as Float32Array<ArrayBuffer>;
}
