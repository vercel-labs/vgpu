import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { createSlimeCreature, previewGoal, scale } from './scene';
import { posts } from './motion';
import { pegAO } from './peg-ao';
import { meta } from './meta';
it('renders separate green lobes around an exposed tabletop, then restores the initial mesh', async (context) => {
  const gpu = await init({ requiredLimits: meta.thumb.requiredLimits }).catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return context.skip(String(error));
  });
  try {
    const out = target(gpu, { size: [32, 32], format: 'rgba16float' });
    const scene = await createSlimeCreature(gpu, out);
    out.resize([320, 180]);
    async function render() {
      frame(gpu, (f) => scene.encode(f, out, 0));
      const pixels = await out.color.readFloats({ mipLevel: 0, region: 'all' });
      expect(pixels.every(Number.isFinite)).toBe(true);
      return pixels.slice();
    }
    expect(Math.max(...scene.slime.drops.map((p) => p.y))).toBeLessThan(3);
    const start = await render();
    // Compare patches on the same plank inside and outside the projected window.
    function patch(x: number, y: number) {
      let red = 0;
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) red += start[4 * ((y + j) * 320 + x + i)]!;
      return red / 64;
    }
    expect(patch(56, 86)).toBeGreaterThan(patch(8, 86) * 1.6);
    const s = scene.slime;
    for (let i = 0; i < 45; i++) s.advance(1 / 30);
    function green(p: Float32Array, x: number) {
      let n = 0;
      for (let y = 45; y < 140; y++) {
        const k = 4 * (320 * y + x);
        if (p[k + 1]! > p[k]! + 0.16) n++;
      }
      return n;
    }
    const settled = await render();
    expect(green(settled, 160)).toBeGreaterThan(20);
    s.slice();
    for (let i = 0; i < 120 && s.drive.phase !== 'wait'; i++) s.advance(1 / 30);
    const cut = await render();
    expect(green(cut, 160)).toBeLessThan(5);
    // Peg occlusion may hide the exact center of either lobe.
    const band = (x: number) => Math.max(...Array.from({ length: 55 }, (_, i) => green(cut, x + i)));
    expect(band(85)).toBeGreaterThan(15);
    expect(band(180)).toBeGreaterThan(15);
    scene.reset();
    expect((await render()).every((v, i) => v === start[i])).toBe(true);
    // Count separate bands of dark blue iris pixels, excluding the blue
    // peg on the left. A blink, a lone lens or a pair straddling the red
    // peg would change the count or put a band on the wrong side.
    function pupils(pixels: Float32Array) {
      const bands: number[] = [];
      let previous = -2;
      for (let x = 106; x < 320; x++) {
        let rows = 0;
        for (let y = 10; y < 170; y++) {
          const k = 4 * (320 * y + x);
          const r = pixels[k]!,
            g = pixels[k + 1]!,
            b = pixels[k + 2]!;
          if (r < 0.065 && g < 0.1 && b < 0.12 && b > r + 0.02) rows++;
        }
        if (rows < 2) continue;
        if (x > previous + 1) bands.push(x);
        previous = x;
      }
      return bands;
    }
    for (let i = 0; i <= 170; i++) {
      previewGoal(s, i / 30);
      s.advance(1 / 30);
      if (i >= 138 && i <= 156 && i % 3 === 0) {
        const eyes = pupils(await render());
        expect(eyes, `frame ${i}`).toHaveLength(2);
        const pegEdge = 160 + scale(320, 180) * (posts[0][0] + posts[0][3]);
        expect(eyes[0]!, `frame ${i}`).toBeGreaterThan(pegEdge);
      }
    }
    expect(s.creatures()).toHaveLength(2);
    expect(pupils(await render())).toHaveLength(4);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
}, 120000);

it('bakes less sky visibility under the feet and inside each lid ring', () => {
  for (const offset of [0, 384, 768]) {
    const floor = pegAO.slice(offset, offset + 128);
    const lid = pegAO.slice(offset + 256, offset + 384);
    expect(floor[3]!).toBeLessThan(floor[124]! * 0.6);
    const ring = offset === 768 ? 94 : 108;
    expect(Math.min(...lid.slice(ring - 4, ring + 5))).toBeLessThan(lid[0]! * 0.85);
  }
});
