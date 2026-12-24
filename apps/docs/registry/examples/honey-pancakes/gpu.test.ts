import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { meta } from './meta';
import { createBreakfast } from './scene';

it('emits only at the nozzle, keeps old drops through a sweep and drains onto the plate', async (context) => {
  const gpu = await init({ requiredLimits: meta.thumb.requiredLimits }).catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return context.skip(String(error));
  });
  try {
    const output = target(gpu, { size: [32, 32], format: 'rgba16float' });
    const scene = await createBreakfast(gpu, output);
    output.resize([256, 144]);
    async function render() {
      frame(gpu, (f) => scene.encode(f, output, 0));
      const pixels = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      expect(pixels.every(Number.isFinite)).toBe(true);
      return pixels.slice();
    }
    async function particles() {
      const p = new Float32Array(await scene.positions.read());
      expect(p.every(Number.isFinite)).toBe(true);
      return Array.from({ length: p.length / 4 }, (_, i) => p.slice(4 * i, 4 * i + 4)).filter((v) => v[3] === 1);
    }
    const advance = (frames: number, yaw = 0, rate = 1) => {
      for (let i = 0; i < frames; i++) frame(gpu, (f) => scene.advance(f, 1 / 30, { yaw, rate, zoom: 1 }));
    };
    const clean = await render();
    // At 3/120 s the second drop has just left the aperture (offset -0.294, -0.17).
    frame(gpu, (f) => scene.advance(f, 3 / 120));
    const emitted = (await particles())[1]!;
    const phase = 2 * Math.PI * 1.2 * (3 / 120);
    expect(emitted[0]).toBeCloseTo(14 - 0.294 + 0.6 * Math.cos(phase), 4);
    expect(emitted[2]).toBeCloseTo(20.25 - 0.17 + 0.6 * Math.sin(phase), 4);
    frame(gpu, (f) => scene.advance(f, 1 / 120));
    advance(4);
    const baseline = await particles();
    advance(12);
    const unsteered = await particles();
    scene.reset();
    advance(3);
    const first = await particles();
    expect(first.length).toBeGreaterThan(0);
    expect(first.every((p) => p[1]! > 16)).toBe(true);
    advance(2, 1);
    const onset = await particles();
    // Compare the same wobble phase with and without steering. A target jump starts slowly, not at full speed.
    const newest = onset.length - 1;
    expect(Math.abs(onset[newest]![0]! - baseline[newest]![0]!)).toBeLessThan(0.4);
    advance(12, 1);
    const moving = await particles();
    expect(moving[0]![1]).toBeLessThan(first[0]![1]!);
    expect(moving[0]![0]).toBeCloseTo(unsteered[0]![0]!, 0);
    expect(moving.at(-1)![0]).toBeLessThan(unsteered.at(-1)![0]! - 2);
    // Over the middle of the stack, honey needs nine seconds to creep to the rim. Pour at the rim, so
    // it only has to run down the side.
    advance(120, 3);
    const landed = await particles();
    // 137 frames at 84 drops a second: none got lost.
    expect(landed.length).toBe(383);
    expect(landed.some((p) => p[1]! < 0.6)).toBe(true);
    // The first ones fell on the middle, so the stack still carries them.
    expect(landed.slice(0, 20).every((p) => p[1]! > 5)).toBe(true);
    // The melting butter alone changes about 600 of these.
    const wet = await render();
    expect(wet.filter((v, i) => Math.abs(v - clean[i]!) > 0.08).length).toBeGreaterThan(5000);
    expect((await render()).every((v, i) => v === wet[i])).toBe(true);
    advance(25, 0, 0);
    const stopped = await particles();
    expect(stopped.length).toBe(landed.length);
    expect(stopped.every((p) => p[1]! < 13)).toBe(true);
    scene.reset();
    expect((await particles()).length).toBe(0);
    expect((await render()).every((v, i) => v === clean[i])).toBe(true);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
}, 120000);
