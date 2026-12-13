// Opt in on a native device with timestamp-query. Readback compares both paths
// but is not in the measured render pass. Nothing on disk is rewritten.
import { readFileSync } from 'node:fs';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { resolveShader } from '@vgpu/wgsl/runtime';
import { effect, frame, init, storage, target, timer } from 'vgpu/node';
import { expect, it } from 'vitest';
import { knot } from './demo/picture';
import { buildSahBvh } from './sah-bvh';

const width = 1280;
const height = 720;
const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');

// Both variants load the same indexed positions. The virtual adapter in this
// benchmark replaces only access.wgsl; the original traversal runs verbatim.
const indexed = `
fn vertex(i: u32) -> vec3f {
  let k = 3u * indices[i];
  return vec3f(xyz[k], xyz[k+1u], xyz[k+2u]);
}
fn loadTriangle(id: u32) -> SahBvhTriangle {
  let i = 3u * id;
  return SahBvhTriangle(vertex(i), vertex(i+1u), vertex(i+2u));
}`;
const adapter = `import { SahBvhNode, SahBvhTriangle } from "./types.wgsl";
${indexed}
export fn sahBvhCount() -> u32 { return arrayLength(&tree); }
export fn sahBvhNode(i: u32) -> SahBvhNode { return tree[i]; }
export fn sahBvhIndex(i: u32) -> u32 { return ids[i]; }
export fn sahBvhTriangle(id: u32) -> SahBvhTriangle { return loadTriangle(id); }`;
const loop = `fn trace(ray: Ray, stopEarly: bool) -> SahBvhHit {
  var s = sahBvhStart(ray, arrayLength(&tree), stopEarly);
  while (!s.done) {
    if (s.first < s.end) {
      let id = ids[s.first];
      s = sahBvhTriangleStep(s, id, loadTriangle(id));
    } else {
      s = sahBvhStep(s, tree[s.node]);
    }
  }
  return s.best;
}`;

async function shader(steps: boolean, shadow: boolean, count: boolean) {
  const entry = 'sah-bvh/compare.wgsl';
  const ray = 'ray-primitive-intersections/ray-primitive-intersections.wgsl';
  const source = `import { Ray } from "../${ray}";
import { SahBvhNode, SahBvhTriangle, SahBvhHit } from "./types.wgsl";
${steps ? 'import { sahBvhStart, sahBvhStep, sahBvhTriangleStep } from "./steps.wgsl";' : 'import { sahBvhTrace } from "./sah-bvh.wgsl";'}
@group(0) @binding(0) var<storage, read> tree: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> ids: array<u32>;
@group(0) @binding(2) var<storage, read> xyz: array<f32>;
@group(0) @binding(3) var<storage, read> indices: array<u32>;
@group(0) @binding(4) var<storage, read> rays: array<Ray>;
${steps ? indexed + '\n' + loop : ''}
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let ray = rays[u32(pos.y)*1280u+u32(pos.x)];
  let h = ${steps ? 'trace' : 'sahBvhTrace'}(ray, ${shadow});
  return vec4f(f32(h.id + 1u),h.t,f32(h.steps),${count ? 'f32(h.tests)' : '0.'});
}`;
  // Add a counter only to the virtual validation shaders, never to timed code.
  function instrument(name: string, best: string) {
    const text = read(name);
    if (!count) return text;
    return text
      .replace('0xffffffffu, 0u)', '0xffffffffu, 0u, 0u)')
      .replace('let h = rayTriangle(', `${best}.tests++; let h = rayTriangle(`)
      .replace(`id, ${best}.steps)`, `id, ${best}.steps, ${best}.tests)`);
  }
  const types = read('./types.wgsl');
  const modules = {
    [entry]: source,
    [ray]: read('../' + ray),
    'sah-bvh/types.wgsl': count ? types.replace('steps: u32', 'steps: u32, tests: u32') : types,
    'sah-bvh/steps.wgsl': instrument('./steps.wgsl', 's.best'),
    'sah-bvh/sah-bvh.wgsl': instrument('./sah-bvh.wgsl', 'best'),
    'sah-bvh/access.wgsl': adapter,
  };
  return prepareShader(await resolveShader({ entry, modules }), entry);
}

it.runIf(process.env.SAH_BVH_TRIAL === '1')(
  'compares indexed traversal at 720p',
  async () => {
    const gpu = await init({ requiredFeatures: ['timestamp-query'] });
    try {
      const errors: unknown[] = [];
      gpu.onError((e) => errors.push(e));
      const { positions, indices } = knot(1000, 50);
      const { nodes, order } = buildSahBvh(positions, indices);
      const upload = (data: Uint32Array<ArrayBuffer> | Float32Array<ArrayBuffer>) => {
        const buffer = storage(gpu, data.byteLength, 'read');
        buffer.write(data);
        return buffer;
      };
      // Publish the same rounded camera inputs to both pipelines. No per-shader
      // contraction or normalization can perturb rays grazing a box face.
      const rays = new Float32Array(width * height * 8);
      const sin = Math.sin(0.55),
        cos = Math.cos(0.55);
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const u = (x + 0.5 - width / 2) / height,
            v = (y + 0.5 - height / 2) / height;
          const length = Math.hypot(1.49, u, v);
          rays.set(
            [
              -6 * sin,
              0.22,
              6 * cos,
              0,
              (1.49 * sin + u * cos) / length,
              -v / length,
              (-1.49 * cos + u * sin) / length,
              20,
            ],
            8 * (y * width + x),
          );
        }
      const set = {
        rays: upload(rays),
        tree: upload(nodes),
        ids: upload(order),
        xyz: upload(positions),
        indices: upload(indices),
      };
      const output = target(gpu, { size: [width, height], format: 'rgba32float' });
      const clock = timer(gpu);
      const times: number[] = [];
      clock.onResults((spans) => times.push(spans.rays!));
      for (const shadow of [false, true]) {
        const readback = async (steps: boolean) => {
          const pass = effect(gpu, await shader(steps, shadow, true), { set });
          pass.draw({ target: output });
          const data = await output.color.readFloats({ mipLevel: 0, region: 'all' });
          pass.dispose();
          return data;
        };
        const a = await readback(false),
          b = await readback(true);
        let boxes = 0,
          triangles = 0,
          hits = 0,
          mismatches = 0;
        for (let i = 0; i < a.length; i += 4) {
          if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) {
            if (mismatches++ < 3)
              process.stdout.write(`Mismatch at pixel ${i / 4}: ${a.slice(i, i + 4)} vs ${b.slice(i, i + 4)}\n`);
          }
          hits += Number(a[i]! > 0);
          boxes += a[i + 2]!;
          triangles += a[i + 3]!;
        }
        expect(hits).toBeGreaterThan(0);
        expect(triangles).toBeGreaterThanOrEqual(hits);
        process.stdout.write(JSON.stringify({ shadow, hits, boxes, triangles, mismatches }) + '\n');
        expect(mismatches).toBe(0);
        const passes = await Promise.all(
          [false, true].map(async (steps) => effect(gpu, await shader(steps, shadow, false), { set })),
        );
        // ABBA then BAAB: equal representation early and late in the run.
        const pooled: number[][] = [[], []];
        for (const variant of [0, 1, 1, 0, 1, 0, 0, 1]) {
          const pass = passes[variant]!;
          for (let i = 0; i < 8; i++) pass.draw({ target: output });
          await gpu.settled();
          times.length = 0;
          for (let i = 0; i < 40; i++) {
            frame(gpu, (f) => f.pass({ target: output, timer: clock.span('rays') }, (p) => p.draw(pass)));
            await gpu.settled();
          }
          expect(times.length).toBe(40);
          expect(times.every((x) => x > 0 && Number.isFinite(x))).toBe(true);
          pooled[variant]!.push(...times);
          times.sort((a, b) => a - b);
          const ms = (times[19]! + times[20]!) / 2;
          process.stdout.write(
            JSON.stringify({ shadow, steps: !!variant, ms, millionRays: (width * height) / ms / 1000 }) + '\n',
          );
        }
        pooled.forEach((samples, variant) => {
          samples.sort((a, b) => a - b);
          const ms = (samples[79]! + samples[80]!) / 2;
          process.stdout.write(
            JSON.stringify({
              shadow,
              steps: !!variant,
              frames: samples.length,
              medianMs: ms,
              millionRays: (width * height) / ms / 1000,
            }) + '\n',
          );
        });
        for (const pass of passes) pass.dispose();
      }
      expect(errors).toEqual([]);
    } finally {
      gpu.dispose();
    }
  },
  90000,
);
