import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import { init, frame, target } from 'vgpu/node';
import * as mock from 'vgpu/mock';
import { decodeFold } from './geometry';
import { createGallery, initial } from './gallery';
const bytes = Uint8Array.from(
  readFileSync(new URL('../../public/models/path-traced-sculpture/fold.glb', import.meta.url)),
).buffer;
it('retains a closed strip, smooth normals and contact with the plinth', () => {
  const { vertices, faces, normals } = decodeFold(bytes);
  expect(vertices.length).toBe(25600);
  expect(faces.length).toBe(51200);
  expect(vertices.flat().every(Number.isFinite)).toBe(true);
  expect(normals.every((n) => Math.abs(Math.hypot(...n) - 1) < 1e-6)).toBe(true);
  expect(Math.min(...vertices.map((p) => p[1]))).toBeCloseTo(0.8, 2);
  const edges = new Map<number, number>();
  for (const [a, b, c] of faces)
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const key = Math.min(u, v) * vertices.length + Math.max(u, v);
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  expect([...edges.values()].every((n) => n === 2)).toBe(true);
  expect(vertices.length - edges.size + faces.length).toBe(0);
  expect(() => decodeFold(bytes.slice(0, -8))).toThrow(/GLB/);
});
it('encodes trace, accumulation and film in order in the supplied frame', async () => {
  const gpu = await mock.init();
  try {
    const out = mock.target(gpu, { size: [32, 18], format: 'rgba8unorm' });
    const gallery = await createGallery(gpu, bytes, [32, 18]);
    const steps: string[] = [];
    mock.frame(gpu, (f) => {
      const compute = f.computePass.bind(f);
      const pass = f.pass.bind(f);
      f.computePass = ((...args: Parameters<typeof compute>) => {
        steps.push(args[0].label ?? '');
        return (compute as (...a: unknown[]) => void)(...args);
      }) as typeof compute;
      f.pass = ((...args: Parameters<typeof pass>) => {
        steps.push('film');
        return (pass as (...a: unknown[]) => void)(...args);
      }) as typeof pass;
      gallery.encode(f, out);
    });
    expect(steps).toEqual(['mis-trace', 'mis-accumulate', 'film']);
    gallery.dispose();
  } finally {
    gpu.dispose();
  }
});
it('produces finite repeatable radiance and resets on camera changes only', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    ctx.skip(String(e));
  });
  if (!gpu) return;
  try {
    const out = target(gpu, { size: [96, 54], format: 'rgba16float' });
    const gallery = await createGallery(gpu, bytes, [96, 54]);
    const draw = async () => {
      for (let i = 0; i < 4; i++) frame(gpu, (f) => gallery.encode(f, out));
      const rgb = new Float32Array(await gallery.radiance.read());
      expect(rgb.every(Number.isFinite)).toBe(true);
      expect(rgb.some((v) => v > 1)).toBe(true);
      return out.color.readFloats({ mipLevel: 0, region: 'all' });
    };
    const first = await draw();
    expect(first.every(Number.isFinite)).toBe(true);
    gallery.set({ ...initial, exposure: 1.1 });
    expect(gallery.samples).toBe(4);
    gallery.set({ ...initial, yaw: -0.22 });
    expect(gallery.samples).toBe(0);
    expect(await draw()).not.toEqual(first);
    gallery.set(initial);
    expect(await draw()).toEqual(first);
    gallery.dispose();
  } finally {
    gpu.dispose();
  }
});
