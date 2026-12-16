import { expect, it } from 'vitest';
import { init, frame, target } from 'vgpu/node';
import { camera, createEveningGust, lightAt, type Lighting } from './scene';
it('keeps the four-metre pivot centered and clamps both axes', () => {
  for (const aspect of [16 / 9, 390 / 740])
    for (const x of [-1, 1])
      for (const y of [-1, 1]) {
        const c = camera(aspect, x, y);
        expect(camera(aspect, 2 * x, 2 * y)).toEqual(c);
        for (const [i, v] of c.forward.entries())
          expect(c.position[i]! + 4 * v).toBeCloseTo(i === 2 ? -4 : 0, 6);
        expect(Math.hypot(...c.forward)).toBeCloseTo(1, 6);
      }
});
it('continues the solar track through the horizon without turning or stopping', () => {
  const [x, y] = lightAt(1).light;
  const [dx, dy] = lightAt(2).light;
  for (const t of [0.6, 0.9, 1.1, 1.5]) {
    const [u, v] = lightAt(t).light;
    expect((u - x) * (dy - y)).toBeCloseTo((v - y) * (dx - x), 6);
  }
  expect(lightAt(0.99).light[0] - x).toBeGreaterThan(0.001);
  expect(lightAt(0.99).light[0] - x).toBeCloseTo(x - lightAt(1.01).light[0], 6);
});
it('moves the grass, restores the card pose and redraws portrait after resize', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_VALIDATE === 'require' || process.env.VGPU_DOCKER_TEST) throw e;
    return ctx.skip(String(e));
  });
  try {
    const out = target(gpu, { size: [320, 180], format: 'rgba8unorm' });
    const scene = await createEveningGust(gpu, out);
    async function capture(
      time: number,
      stepped = true,
      x = 0,
      ao = true,
      y = 0,
      lighting: Lighting | number = 'Night',
    ) {
      frame(gpu, (f) => scene.encode(f, out, time, stepped, [x, y], ao, lighting));
      await gpu.settled();
      const data = new Uint8Array(await out.color.read({ mipLevel: 0, region: 'all' }));
      expect(new Set(data).size).toBeGreaterThan(120);
      return data;
    }
    const first = await capture(0);
    // The moon crosses behind the eye before the sun rises from below.
    expect(lightAt(0.5).light[2]).toBeGreaterThan(0);
    expect(lightAt(0.55).power).toBe(0);
    expect(lightAt(0.6).light[1]).toBeLessThan(0);
    // Follow the rising sun across the sky opening.
    for (const [phase, x, y] of [
      [1.1, 165, 78],
      [1.2, 161, 69],
    ] as const) {
      const image = await capture(0, true, 0, true, 0, phase);
      const disc = (y * 320 + x) * 4;
      const away = await capture(0, true, 0, true, 0, phase + 0.25);
      expect(image[disc + 1]!).toBeGreaterThan(away[disc + 1]! + 15);
    }
    const sunrise = await capture(0, true, 0, true, 0, 'Sunrise');
    const day = await capture(0, true, 0, true, 0, 'Day');
    // The lantern cores stop emitting, while the ridge changes from amber to blue.
    for (const x of [63, 257]) {
      const core = (80 * 320 + x) * 4;
      expect(first[core]!).toBeGreaterThan(230);
      for (const frame of [sunrise, day]) expect(frame[core]!).toBeLessThan(180);
    }
    const ridge = (81 * 320 + 178) * 4;
    expect(sunrise[ridge]!).toBeGreaterThan(sunrise[ridge + 2]! + 30);
    expect(day[ridge + 2]!).toBeGreaterThan(day[ridge]!);
    const unoccluded = await capture(0, true, 0, false);
    // The top beam and braces should gain contact shadows, not the open sky.
    let darker = 0;
    for (let y = 15; y < 65; y++)
      for (let x = 0; x < 320; x++) {
        const j = (320 * y + x) * 4 + 2;
        if (unoccluded[j]! - first[j]! > 3) darker++;
      }
    expect(darker).toBeGreaterThan(60);
    const sky = (320 * 80 + 160) * 4;
    expect(Math.abs(first[sky + 2]! - unoccluded[sky + 2]!)).toBeLessThan(2);
    // Follow the same two slats towards the camera-facing edge of the beam.
    // The beam blocks direct lantern light even with ambient occlusion off.
    function roofRed(image: Uint8Array, row: number, side: number) {
      const x = Math.floor(160 + side * 1.65 * (90 - row - 0.5));
      let sum = 0;
      for (let i = x - 3; i <= x + 3; i++) sum += image[(320 * row + i) * 4]!;
      return sum / 7;
    }
    for (const image of [first, unoccluded]) {
      for (const side of [-1, 1]) {
        expect(roofRed(image, 16, side)).toBeLessThan(roofRed(image, 11, side) - 10);
      }
    }
    // Pitch about the pivot moves the near lanterns down relative to the horizon.
    const high = await capture(0, true, 0, true, 1);
    const low = await capture(0, true, 0, true, -1);
    function lampCenter(image: Uint8Array, start: number, vertical = false) {
      let sum = 0,
        count = 0;
      for (let y = 60; y < 100; y++)
        for (let x = start; x < start + 97; x++) {
          const j = (y * 320 + x) * 4;
          if (image[j]! > 240 && image[j + 1]! > 181 && image[j + 2]! < 210) {
            sum += vertical ? y : x;
            count++;
          }
        }
      expect(count).toBeGreaterThan(80);
      return sum / count;
    }
    for (const x of [0, 223]) {
      const shift = lampCenter(high, x, true) - lampCenter(low, x, true);
      const expectedShift = (2 * (180 / 0.9) * 0.022 * (4 - 3.28)) / 3.28;
      expect(Math.abs(shift - expectedShift)).toBeLessThan(0.8);
    }
    const other = await capture(1);
    for (const x of [0, 223]) {
      const drift = lampCenter(other, x) - lampCenter(first, x);
      expect(drift).toBeGreaterThan(0.35);
      expect(drift).toBeLessThan(1.6);
    }
    // Keep the moving meadow separate from the stationary floor below it.
    const changed = (row: number, end: number) =>
      other.slice(320 * row * 4, 320 * end * 4).filter((v, i) => Math.abs(v - first[i + 320 * row * 4]!) > 20)
        .length;
    expect(changed(106, 131)).toBeGreaterThan(1000);
    // The deck fills rows 150–179. Its middle should be where the eave
    // cuts off the moonlight, with the far boards still in the light.
    let firstShadow = 180;
    for (let y = 152; y < 180; y++) {
      let blue = 0;
      for (let x = 120; x < 200; x++) blue += first[(320 * y + x) * 4 + 2]!;
      if (blue / 80 < 90) {
        firstShadow = y;
        break;
      }
    }
    expect(firstShadow).toBeGreaterThanOrEqual(163);
    expect(firstShadow).toBeLessThanOrEqual(167);

    function deckLight(start: number, end: number) {
      let red = 0,
        blue = 0;
      for (let y = 152; y < 163; y++) {
        for (let x = start; x < end; x++) {
          const j = (320 * y + x) * 4;
          red += first[j]!;
          blue += first[j + 2]!;
        }
      }
      return { blue: blue / (11 * (end - start)), warmth: red / blue };
    }
    const center = deckLight(140, 180);
    expect(center.blue).toBeGreaterThan(105);
    expect(center.warmth).toBeLessThan(0.6);
    for (const side of [deckLight(29, 59), deckLight(261, 291)]) {
      expect(side.warmth).toBeGreaterThan(center.warmth + 0.08);
    }
    expect((await capture(0)).every((v, i) => v === first[i])).toBe(true);
    // Compare temporal changes over the open band beneath the canopy, not moving grass.
    let prior: Int16Array | undefined;
    let change = 0,
      samples = 0,
      signal = 0;
    for (let i = 0; i < 8; i++) {
      const t = i / 30;
      const a = await capture(t);
      const b = await capture(t, false);
      const difference = Int16Array.from(a, (v, j) => v - b[j]!);
      for (let y = 62; y < 80; y++)
        for (let x = 130; x < 214; x++) {
          const j = (320 * y + x) * 4;
          signal += Math.abs(difference[j]!);
          if (prior) {
            change += Math.abs(difference[j]! - prior[j]!);
            samples++;
          }
        }
      prior = difference;
    }
    console.info({ signal, meanExtraChange: change / samples });
    expect(signal).toBeGreaterThan(0);
    expect(change / samples).toBeLessThan(1);
    out.resize([160, 240]);
    await capture(0.5);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
}, 30000);
