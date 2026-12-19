import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { createNightStreet, initial, modes } from './night-street';

it('renders finite repeatable images at both scales across mode switches', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const output = target(gpu,{ size:[192,108],format:'rgba16float' });
    const scene = await createNightStreet(gpu,output.size);
    for (const half of [false,true]) {
      for (const mode of modes) {
        async function capture() {
          scene.reset();
          for (let i = 0; i < 3; i++) frame(gpu,f => scene.encode(f,output,0,{ ...initial, mode, half }));
          return Promise.all([...scene.images,output].map(t => t.color.readFloats({ mipLevel:0,region:'all' })));
        }
        const a = await capture();
        const b = await capture();
        a.forEach((values,i) => {
          expect(values.every(Number.isFinite)).toBe(true);
          expect(values.every((x,j) => x === b[i]![j])).toBe(true);
        });
        expect(a.at(-1)!.some((x,i) => i%4 === 0 && x > 0.55)).toBe(true);
      }
    }
    for (const lamp of scene.lamps) {
      const values = await lamp.color.readFloats({ mipLevel:0,region:'all' });
      expect(values.every(Number.isFinite)).toBe(true);
      expect(values.some((z,i) => i%4 === 0 && z > 0.5 && z < 6)).toBe(true);
    }
    async function lit(shadows: boolean) {
      frame(gpu,f => scene.encode(f,output,0,{ ...initial,mode:'None',shadows }));
      return scene.images[1]!.color.readFloats({ mipLevel:0,region:'all' });
    }
    const off = await lit(false);
    const on = await lit(true);
    expect(on.some((v,i) => i%4 !== 3 && off[i]!-v > 0.005)).toBe(true);
    scene.dispose();
  } finally { gpu.dispose(); }
});

// A pure yaw at zero pitch rotates every camera ray by the same angle,
// independent of depth. Sample each frame on the first frame's pixel grid.
function temporalDeviation(frames: Float32Array[], width: number, yawStep: number) {
  const height = frames[0]!.length / width;
  const focal = height / (2 * 0.445);
  const deviations: number[] = [];
  for (let y = 0; y < height; y++) {
    pixels: for (let x = 0; x < width; x++) {
      let mean = 0, m2 = 0;
      for (const [i, image] of frames.entries()) {
        const angle = i * yawStep;
        const dx = (x + 0.5 - width / 2) / focal;
        const z = Math.cos(angle) + dx * Math.sin(angle);
        const u = yawStep ? width / 2 - 0.5 + focal * (dx * Math.cos(angle) - Math.sin(angle)) / z : x;
        const v = height / 2 - 0.5 + (y + 0.5 - height / 2) / z;
        if (u < 0 || v < 0 || u > width - 1 || v > height - 1) continue pixels;
        const left = Math.floor(u), top = Math.floor(v);
        const row = (j: number) => image[j*width+left]! * (1-u+left) + image[j*width+Math.ceil(u)]! * (u-left);
        const value = row(top) * (1-v+top) + row(Math.ceil(v)) * (v-top);
        const delta = value - mean;
        mean += delta / (i+1);
        m2 += delta * (value-mean);
      }
      deviations.push(Math.sqrt(m2 / frames.length));
    }
  }
  expect(deviations.length).toBeGreaterThan(width * height * 0.9);
  deviations.sort((a,b) => a-b);
  return {
    mean: deviations.reduce((a,b) => a+b, 0) / deviations.length,
    p999: deviations[Math.ceil(0.999 * deviations.length)-1]!,
  };
}

it('keeps a settled street steady across consecutive frames at both scales', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const output = target(gpu, { size:[192,108], format:'rgba16float' });
    const scene = await createNightStreet(gpu, output.size);
    for (const half of [false,true]) for (const mode of modes) {
      async function measure(yawStep: number) {
        const state = { ...initial, mode, half, pitch: yawStep ? 0 : initial.pitch };
        const render = () => frame(gpu, f => scene.encode(f, output, 0, state));
        scene.reset();
        for (let i = 0; i < 12; i++) render();
        const frames: Float32Array[] = [];
        for (let i = 0; i < 32; i++) {
          state.yaw = initial.yaw + i * yawStep;
          render();
          const rgba = await output.color.readFloats({ mipLevel:0, region:'all' });
          // Undo the display shader’s square root before computing relative luminance.
          frames.push(Float32Array.from({ length:rgba.length/4 }, (_,p) =>
            0.2126*rgba[p*4]! ** 2 + 0.7152*rgba[p*4+1]! ** 2 + 0.0722*rgba[p*4+2]! ** 2));
        }
        return temporalDeviation(frames, output.size[0], yawStep);
      }
      const still = await measure(0);
      const moving = await measure(0.001);
      console.info({ mode, half, still, moving });
      // A complete cycle should repeat. Allow less than one linear 8-bit
      // step in the tail and a tenth of that across the image.
      expect(Number.isFinite(moving.mean)).toBe(true);
      expect.soft(still.mean).toBeLessThan(0.1/255);
      expect.soft(still.p999).toBeLessThan(1/255);
    }
    // Stability must not come from freezing the output. Only time changes here.
    async function settled(time: number) {
      for (let i = 0; i < 12; i++) frame(gpu, f => scene.encode(f, output, time));
      return output.color.readFloats({ mipLevel:0, region:'all' });
    }
    const start = await settled(0);
    const rippled = await settled(2);
    expect(rippled.some((v,i) => i > start.length/2 && Math.abs(v-start[i]!) > 0.01)).toBe(true);
    scene.dispose();
  } finally { gpu.dispose(); }
}, 120_000);
