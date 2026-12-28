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

/** Frames after which the temporal mode repeats: `samples` in night-street.ts. */
const CYCLE = 8;

/** How far each pixel's brightness strays over some frames: the mean over the picture, and all but its worst thousandth. */
function strays(frames: Float32Array[]) {
  const deviations = Array.from(frames[0]!, (_, i) => {
    const values = frames.map(f => f[i]!), mean = values.reduce((a,b) => a+b, 0) / values.length;
    return Math.sqrt(values.reduce((a,v) => a + (v-mean) ** 2, 0) / values.length);
  }).sort((a,b) => a-b);
  return { mean: deviations.reduce((a,b) => a+b, 0) / deviations.length, p999: deviations[Math.ceil(0.999*deviations.length)-1]! };
}

it('keeps a settled street steady across consecutive frames at both scales', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const output = target(gpu, { size:[192,108], format:'rgba16float' });
    const scene = await createNightStreet(gpu, output.size);
    async function luminance() {
      const rgba = await output.color.readFloats({ mipLevel:0, region:'all' });
      // Undo the display shader’s square root before computing relative luminance.
      return Float32Array.from({ length:rgba.length/4 }, (_,p) =>
        0.2126*rgba[p*4]! ** 2 + 0.7152*rgba[p*4+1]! ** 2 + 0.0722*rgba[p*4+2]! ** 2);
    }
    for (const half of [false,true]) for (const mode of modes) {
      const state = { ...initial, mode, half };
      // Only the temporal mode changes from frame to frame, in a cycle of CYCLE samples. The others repeat at once.
      const cycle = mode === 'Temporal' ? CYCLE : 1;
      scene.reset();
      for (let i = 0; i < cycle; i++) frame(gpu, f => scene.encode(f,output,0,state));
      const frames: Float32Array[] = [];
      for (let i = 0; i <= cycle; i++) {
        frame(gpu, f => scene.encode(f,output,0,state));
        frames.push(await luminance());
      }
      const still = strays(frames);
      // A complete cycle should repeat. Allow less than one linear 8-bit
      // step in the tail and a tenth of that across the image.
      expect.soft(still.mean).toBeLessThan(0.1/255);
      expect.soft(still.p999).toBeLessThan(1/255);
      state.yaw += 0.001;
      frame(gpu, f => scene.encode(f,output,0,state));
      expect((await luminance()).every(Number.isFinite)).toBe(true);
    }
    // Stability must not come from freezing the output. Only time changes here.
    async function settled(time: number) {
      for (let i = 0; i < CYCLE; i++) frame(gpu, f => scene.encode(f, output, time));
      return output.color.readFloats({ mipLevel:0, region:'all' });
    }
    // The first frames after a change of mode are still filling the history, so let those pass.
    await settled(0);
    const start = await settled(0);
    const rippled = await settled(2);
    expect(rippled.some((v,i) => i > start.length/2 && Math.abs(v-start[i]!) > 0.01)).toBe(true);
    scene.dispose();
  } finally { gpu.dispose(); }
}, 120_000);
