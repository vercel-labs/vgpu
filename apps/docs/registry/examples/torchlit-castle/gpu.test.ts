import { init, target } from 'vgpu/node';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createStill } from './demo/still';

let gpu: Awaited<ReturnType<typeof init>> | undefined, reason = '';
beforeAll(async () => {
  try {
    gpu = await init({ requiredLimits: { maxStorageBuffersInVertexStage: 3 } });
  } catch (error) {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    reason = String(error);
  }
});
afterAll(() => gpu?.dispose());

const SIZE = [160, 90] as const;
/** Mean colours, 0 to 255: the mist in front, the gatehouse and the towers beside it, the mist to the left, and the sky. */
async function look(output: ReturnType<typeof target>) {
  const pixels = await output.color.read({ mipLevel: 0, region: 'all' });
  const mean = (x0: number, y0: number, x1: number, y1: number) => {
    const sum = [0, 0, 0];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (const c of [0, 1, 2]) sum[c]! += pixels[4 * (y * SIZE[0] + x) + c]!;
    return sum.map((v) => v / ((x1 - x0) * (y1 - y0))) as [number, number, number];
  };
  return { front: mean(30, 84, 130, 90), walls: mean(54, 48, 106, 66), mist: mean(4, 30, 30, 60), sky: mean(4, 1, 60, 6) };
}

/** The share of pixels whose red differs clearly. */
function changed(a: Uint8Array, b: Uint8Array) {
  let n = 0;
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i]! - b[i]!) > 24) n++;
  return n / (a.length / 4);
}

it('lights the walls with torches, and stays as bright at low quality and another size', async (ctx) => {
  if (!gpu) return ctx.skip(reason);
  const output = target(gpu, { size: [...SIZE], format: 'rgba8unorm' }), still = await createStill(gpu, output, { lite: true });
  try {
    await still.run(3, { warmth: 0 });
    const dark = await look(output);
    await still.run(28);
    const lit = await look(output);
    expect(dark.walls[2]).toBeGreaterThan(dark.walls[0]); // dusk is blue, fire is not
    expect(lit.walls[0]).toBeGreaterThan(1.2 * lit.walls[2]);
    expect(lit.walls[0]).toBeGreaterThan(2 * dark.walls[0]);
    expect(lit.mist[2]).toBeGreaterThan(lit.mist[0]);
    // So close to the output's size that nothing may be scaled wrongly without anyone noticing.
    const before = (await output.color.read({ mipLevel: 0, region: 'all' })).slice() as Uint8Array;
    still.scene.resize([157, 89]);
    await still.run(2);
    expect(changed(before, (await output.color.read({ mipLevel: 0, region: 'all' })) as Uint8Array), 'everything stays in its place').toBeLessThan(0.03);
    still.scene.resize([120, 68]);
    await still.run(1);
    const smaller = await look(output);
    for (const c of [0, 1, 2] as const) expect(Math.abs(smaller.walls[c] - lit.walls[c]), 'nobody should see the size change').toBeLessThan(8);
    still.scene.resize([...SIZE], { low: true });
    await still.run(14);
    const low = await look(output);
    // At real sizes the walls are within 5 of each other. Here low quality has 53 texels of light for the whole picture.
    for (const [part, most] of [['walls', 36], ['mist', 8], ['sky', 8]] as const) for (const c of [0, 1, 2] as const) expect(Math.abs(low[part][c] - lit[part][c]), part).toBeLessThan(most);
  } finally {
    still.dispose();
  }
}, 120_000);

it('lights all of the air at low quality too, though it moves every other frame', async (ctx) => {
  if (!gpu) return ctx.skip(reason);
  const output = target(gpu, { size: [...SIZE], format: 'rgba8unorm' }), front: number[] = [];
  for (const low of [false, true]) {
    const still = await createStill(gpu, output, { lite: true, low });
    try {
      await still.run(10); // each cell of air gets light every fourth time at least
      front.push((await look(output)).front[2]);
    } finally {
      still.dispose();
    }
  }
  expect(front[1]! / front[0]!).toBeGreaterThan(0.94);
  expect(front[1]! / front[0]!).toBeLessThan(1.06);
}, 120_000);

it('shows what the physics does', async (ctx) => {
  if (!gpu) return ctx.skip(reason);
  const output = target(gpu, { size: [...SIZE], format: 'rgba8unorm' }), still = await createStill(gpu, output, { lite: true, low: true });
  const pixels = () => output.color.read({ mipLevel: 0, region: 'all' });
  try {
    await still.run(10);
    const before = (await pixels()).slice() as Uint8Array;
    await still.run(2);
    expect(changed(before, (await pixels()) as Uint8Array), 'a standing castle holds still').toBeLessThan(0.008);
    still.throwBall([3.5, 19, 7], [-20.5, -7.4, -38.9]);
    for (let i = 0; i < 110; i++) still.engine.step();
    await still.run(4, { physics: true });
    const after = (await pixels()) as Uint8Array;
    expect(changed(before, after), 'the keep has come down').toBeGreaterThan(0.02);
    for (let i = 3; i < after.length; i += 4) expect(after[i]).toBe(255);
  } finally {
    still.dispose();
  }
}, 120_000);
