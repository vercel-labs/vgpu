import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { createScene, exposure, focusPoint, initialPose, pose } from './scene';
import { model } from './model';

it('turns the bulb and shade about the same wrist while keeping the base fixed', () => {
  const moved = pose(0, -20).transforms;
  expect(moved.length).toBe(20);
  const lamp = moved.find((t) => model.parts[t.instanceId]!.name === 'opal diffuser')!;
  const bulb = model.parts[lamp.instanceId]!.world;
  const angle = -Math.PI / 9;
  const x = bulb[12]! - 0.69,
    y = bulb[13]! - 2.46;
  expect(lamp.world[12]).toBeCloseTo(0.69 + Math.cos(angle) * x - Math.sin(angle) * y, 5);
  expect(lamp.world[13]).toBeCloseTo(2.46 + Math.sin(angle) * x + Math.cos(angle) * y, 5);
  expect(moved.every((t) => 'group' in model.parts[t.instanceId]!)).toBe(true);
  expect(pose(40, 70)).toEqual(pose(18, 24));
});

it('lights a patch of the desk, moves the light with the shade and restores the image', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    ctx.skip(String(error));
  });
  if (!gpu) return;
  // Average linear luminance before filtering or tone mapping. The rectangle is
  // entirely on the desk, to the right of the base in the initial camera.
  function desk(image: Float32Array, left: number, right: number) {
    let total = 0;
    for (let y = 42; y < 51; y++) {
      for (let x = left; x < right; x++) {
        const i = (y * 96 + x) * 4;
        total += 0.2126 * image[i]! + 0.7152 * image[i + 1]! + 0.0722 * image[i + 2]!;
      }
    }
    return total / (9 * (right - left));
  }
  try {
    const out = target(gpu, { size: [96, 54], format: 'rgba8unorm' });
    const render = async (view: Awaited<ReturnType<typeof createScene>>) => {
      for (let i = 0; i < 64; i++) frame(gpu, (f) => view.tracer.encode(f));
      const data = new Float32Array(await view.tracer.output.read());
      expect(data.every(Number.isFinite)).toBe(true);
      return data;
    };
    const unlit = await createScene(gpu, [96, 54], false);
    const baseline = desk(await render(unlit), 48, 72);
    unlit.dispose();
    const view = await createScene(gpu, [96, 54]);
    const rest = await render(view);
    expect(baseline).toBeGreaterThan(0);
    expect(desk(rest, 48, 72)).toBeGreaterThan(3 * baseline);
    view.tracer.setTransforms(pose(initialPose.arm, 15));
    const aimed = await render(view);
    expect(desk(aimed, 42, 48)).toBeLessThan(0.9 * desk(rest, 42, 48));
    view.tracer.setTransforms(pose(initialPose.arm, initialPose.tilt));
    // Every frame draws new numbers, so the picture comes back, not the exact bits.
    expect(desk(await render(view), 48, 72) / desk(rest, 48, 72)).toBeCloseTo(1, 1);
    view.dispose();
  } finally {
    gpu.dispose();
  }
}, 120_000);

it('keeps the close-up on the bell, with grain only on sprayed metal', () => {
  const painted = model.parts.filter((part) => 'grain' in part);
  expect(painted).toHaveLength(13);
  expect(painted.every((part) => part.color[0] > 2 * part.color[1])).toBe(true);
  const rest = pose(0, 0),
    raised = pose(4, 15);
  expect(focusPoint(rest, 7)).toEqual(focusPoint(raised, 7));
  const focus = focusPoint(rest, 2);
  expect(focus[0]).toBeCloseTo(0.915 + 0.45 * 0.549684, 5);
  expect(focus[1]).toBeCloseTo(2.535 - 0.45 * 0.8045375, 5);
  expect(focusPoint(raised, 2)[1]).toBeGreaterThan(focus[1]!);
});

it('keeps the illuminated desk smooth as the camera stops and the exact average takes over', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    ctx.skip(String(error));
  });
  if (!gpu) return;
  try {
    // Small, because a software renderer has to draw every one of these frames too.
    const size: [number, number] = [144, 81];
    const view = await createScene(gpu, size);
    const out = target(gpu, { size, format: 'rgba8unorm' });
    const yaw = view.rig.yaw;
    for (const offset of [0.2, 0.1, 0]) {
      view.rig.yaw = yaw + offset;
      view.updateCamera();
      frame(gpu, (f) => view.encode(f, out, exposure));
      expect(view.tracer.samples).toBe(0);
    }
    // Same flat patch throughout. Measure adjacent green-channel differences
    // rather than absolute colour so the light's falloff is not counted as noise.
    // The exact average replaces the moving picture on the way, at frame 280.
    let frames = 1;
    for (const stop of [1, 8, 23, 24, 25, 48, 279, 280, 281]) {
      while (frames < stop) {
        frame(gpu, (f) => view.encode(f, out, exposure, frames + 1 === stop));
        if (++frames % 32 === 0) await gpu.settled();
      }
      const pixels = new Uint8Array(await out.color.read({ mipLevel: 0, region: 'all' }));
      // The light falls off evenly across the patch. What varies around that step is noise.
      let sum = 0,
        step = 0,
        squared = 0;
      for (let y = 64; y < 75; y++)
        for (let x = 84; x < 102; x++) {
          const i = (y * size[0] + x) * 4 + 1;
          const change = pixels[i]! - pixels[i - 4]!;
          sum += pixels[i]!;
          step += change;
          squared += change ** 2;
        }
      const noise = Math.sqrt(squared / 198 - (step / 198) ** 2);
      expect(sum / 198).toBeGreaterThan(120);
      expect(noise, `desk noise after ${stop} frames`).toBeLessThan(2);
    }
    view.dispose();
  } finally {
    gpu.dispose();
  }
}, 120_000);

it('shows the same desk while the camera moves as when it rests, without large blotches', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    ctx.skip(String(error));
  });
  if (!gpu) return;
  try {
    // The sampler this replaced drew every pixel on its own: 3.2 levels here, in
    // the same place on screen for every camera.
    const size: [number, number] = [288, 162];
    const view = await createScene(gpu, size);
    const out = target(gpu, { size, format: 'rgba8unorm' });
    const green = async () => {
      const pixels = new Uint8Array(await out.color.read({ mipLevel: 0, region: 'all' }));
      return Float64Array.from({ length: size[0] * size[1] }, (_, i) => pixels[4 * i + 1]!);
    };
    // Arrive in the middle of an orbit, sixteen frames after a cut.
    const yaw = view.rig.yaw - 0.5;
    for (let i = 16; i >= 0; i--) {
      view.rig.yaw = yaw + 0.012 * i;
      view.updateCamera();
      frame(gpu, (f) => view.encode(f, out, exposure));
    }
    expect(view.tracer.samples).toBe(0);
    const moving = await green();
    // After a cut, plain samples show at once.
    view.tracer.reset();
    for (let i = 1; i < 64; i++) frame(gpu, (f) => view.tracer.encode(f));
    frame(gpu, (f) => view.encode(f, out, exposure));
    expect(view.tracer.samples).toBe(64);
    const still = await green();
    // Average 12 x 12 tiles of the pool of light. Fine grain cancels inside a tile; a blotch
    // does not. Tiles that hold the lamp or its shadow are far away.
    let squared = 0,
      worst = 0,
      tiles = 0;
    for (let y = 108; y + 12 <= 156; y += 12)
      for (let x = 150; x + 12 <= 270; x += 12) {
        let sum = 0;
        for (let j = 0; j < 144; j++) {
          const i = (y + Math.floor(j / 12)) * size[0] + x + (j % 12);
          sum += moving[i]! - still[i]!;
        }
        squared += (sum / 144) ** 2;
        worst = Math.max(worst, Math.abs(sum / 144));
        tiles++;
      }
    expect(Math.sqrt(squared / tiles), 'blotches').toBeLessThan(1.2);
    expect(worst, 'worst blotch').toBeLessThan(2.5);
    view.dispose();
  } finally {
    gpu.dispose();
  }
}, 120_000);
