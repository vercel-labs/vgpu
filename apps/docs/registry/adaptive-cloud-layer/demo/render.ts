/** Native split benchmark. Time one draw per submission, not the sum of overlapping timestamps. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { effect, frame, init, target, timer, type Frame, type Target } from 'vgpu/node';

const { importBundled } = await import(new URL('../../thumbnail-support/bundle-module.mjs', import.meta.url).href);
const { createPicture } = await importBundled(new URL('./picture.ts', import.meta.url), 'adaptive-demo') as typeof import('./picture');
const dir = process.argv[2] ?? '.context/clouds';
mkdirSync(dir, { recursive: true });
const gpu = await init({ requiredFeatures: ['timestamp-query'] });
try {
  const output = target(gpu, { size: [1280,720], format: 'rgba8unorm' });
  // The real upsample is fused with sky shading. This standalone copy measures
  // one bilinear sample and a full-size write, without the sky or display curve.
  const blit = effect(gpu, prepareShader(`
    @group(0) @binding(0) var image: texture_2d<f32>;
    @group(0) @binding(1) var linear: sampler;
    @fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
      return textureSampleLevel(image, linear, uv, 0.0);
    }`));
  const clock = timer(gpu);
  const samples: Record<string, number[]> = { view: [], filter: [], table: [], upsample: [] };
  clock.onResults(values => {
    for (const [key, value] of Object.entries(values)) samples[key]!.push(value);
  });
  for (const scale of [2,4] as const) {
    const picture = await createPicture(gpu, output, scale);
    frame(gpu, f => picture.encode(f, output, 0));
    await gpu.settled();
    const png = new PNG({ width: 1280, height: 720 });
    png.data.set(await output.color.read({ mipLevel: 0, region: 'all' }));
    writeFileSync(join(dir, `scale-${scale}.png`), PNG.sync.write(png));
    blit.set({ image: picture.clouds.view, linear: picture.clouds.sampler });
    for (const [speed, sunSpeed] of [[0,0], [Math.PI/6,0], [0,Math.PI/1800]] as const) {
      for (let i = -10; i < 60; i++) {
        if (i === 0) for (const data of Object.values(samples)) data.length = 0;
        if (sunSpeed) {
          const az = Math.atan2(0.31,0.92) + sunSpeed*i/60;
          const r = Math.hypot(0.92,0.31);
          picture.sky.set({ sunDirection: [r*Math.cos(az),0.24,r*Math.sin(az)] });
          frame(gpu, f => picture.sky.encode(f));
          await gpu.settled();
        }
        // After the initial noise and sky bakes the only work is a set of
        // independent effects. Replay each in order before changing uniforms.
        const draws: (() => void)[] = [];
        frame(gpu, f => {
          const record = (arg: Target | { target: Target }, body: Parameters<Frame['pass']>[1]) => {
            if (!('target' in arg)) return; // omit demo composite
            const name = arg.target === picture.clouds.reflection ? 'table'
              : arg.target === picture.clouds.view ? 'filter' : 'view';
            draws.push(() => frame(gpu, one => one.pass({ ...arg, timer: clock.span(name) }, body)));
          };
          f.pass = record as Frame['pass'];
          picture.encode(f, output, 100+i/60, speed*i/60);
        });
        for (const draw of draws) {
          draw();
          await gpu.settled();
        }
        frame(gpu, f => f.pass({ target: output, timer: clock.span('upsample') }, blit));
        await gpu.settled();
      }
      for (const [name, data] of Object.entries(samples)) {
        if (name === 'table' ? data.length < 2 || data.length > 3 : data.length !== 60) throw Error(`Unexpected ${name} samples: ${data.length}`);
        data.sort((a,b) => a-b);
        const meanMs = data.reduce((sum, value) => sum+value, 0) / 60;
        console.log(scale, speed, name, data.length, 'median', data[Math.floor(data.length/2)], 'ms/frame', meanMs, 'sun', sunSpeed, 'max', data.at(-1));
      }
    }
    picture.dispose();
  }
  clock.dispose();
  blit.dispose();
} finally { gpu.dispose(); }
