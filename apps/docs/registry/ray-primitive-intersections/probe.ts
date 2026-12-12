/**
 * Runs `sample-probe.wgsl` for the GPU tests: evaluates one test of `ray-primitive-intersections.wgsl` on
 * many cases at once and returns the four floats of each texel. Test support only.
 */
import { effect, target, type init } from 'vgpu/node';

import type { Ray, Vec3 } from './ray-primitive-intersections';
import probeShader from './sample-probe.wgsl';

export type NodeGpu = Awaited<ReturnType<typeof init>>;

const BATCH = 64;

export const MODE_TRIANGLE = 0;
export const MODE_AABB = 1;
export const MODE_SPHERE = 2;
export const MODE_PLANE = 3;
export const MODE_AT = 4;
export const MODE_INVERSE = 5;

/** `a`, `b`, `c` are the triangle, or (boxMin, boxMax), or the centre, or the plane normal. */
export interface ProbeCase {
  ray: Ray;
  a: Vec3;
  b: Vec3;
  c: Vec3;
  radius: number;
  offset: number;
}

/** The case as the shader sees it: every number rounded to `f32`. */
export function roundedCase(c: ProbeCase): ProbeCase {
  const r = Math.fround;
  const v = (x: Vec3): Vec3 => [r(x[0]), r(x[1]), r(x[2])];
  return {
    ray: { origin: v(c.ray.origin), direction: v(c.ray.direction), tMin: r(c.ray.tMin), tMax: r(c.ray.tMax) },
    a: v(c.a),
    b: v(c.b),
    c: v(c.c),
    radius: r(c.radius),
    offset: r(c.offset),
  };
}

const outputs = new WeakMap<object, ReturnType<typeof target>>();

export async function runProbe(gpu: NodeGpu, cases: readonly ProbeCase[], mode: number): Promise<[number, number, number, number][]> {
  let output = outputs.get(gpu);
  if (!output) {
    // Released with the gpu.
    output = target(gpu, { size: [BATCH, 1], format: 'rgba32float' });
    outputs.set(gpu, output);
  }
  const pass = effect(gpu, probeShader, { label: 'ray-primitive-intersections-probe' });
  const result: [number, number, number, number][] = [];
  try {
    for (let start = 0; start < cases.length; start += BATCH) {
      const slice = cases.slice(start, start + BATCH);
      const padded = Array.from({ length: BATCH }, (_, i) => slice[i] ?? slice[0]!);
      pass.set({
        batch: { cases: padded.map((c) => ({ ray: c.ray, a: c.a, radius: c.radius, b: c.b, offset: c.offset, c: c.c, _pad: 0 })) },
        probe: { mode },
      });
      pass.draw({ target: output });
      const f = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      for (let i = 0; i < slice.length; i++) result.push([f[i * 4]!, f[i * 4 + 1]!, f[i * 4 + 2]!, f[i * 4 + 3]!]);
    }
  } finally {
    pass.dispose();
  }
  return result;
}
