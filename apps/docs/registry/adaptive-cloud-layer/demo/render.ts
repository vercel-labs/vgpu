import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { frame, init, target, timer, type Frame } from 'vgpu/node';

const { importBundled } = await import(new URL('../../thumbnail-support/bundle-module.mjs', import.meta.url).href);
const { createPicture } = await importBundled(new URL('./picture.ts', import.meta.url), 'adaptive-demo') as typeof import('./picture');
const dir = process.argv[2] ?? '.context/clouds';
mkdirSync(dir, { recursive: true });
const gpu = await init({ requiredFeatures: ['timestamp-query'] });
try {
  const output = target(gpu, { size: [1280,720], format: 'rgba8unorm' });
  const clock = timer(gpu);
  const spans = [clock.span('view'), clock.span('reflection')];
  const samples: number[] = [];
  clock.onResults(values => {
    if (values.view != null && values.reflection != null) samples.push(values.view + values.reflection);
  });
  function measure(f: Frame): Frame {
    let index = 0;
    return new Proxy(f, { get(obj, key) {
      if (key === 'pass') return (first: object, ...args: unknown[]) => {
        const span = 'target' in first ? spans[index++] : undefined;
        return (obj.pass as (...values: unknown[]) => void)(span ? { ...first, timer: span } : first, ...args);
      };
      const value = Reflect.get(obj, key, obj);
      return typeof value === 'function' ? value.bind(obj) : value;
    } });
  }
  for (const scale of [2,4] as const) {
    const picture = await createPicture(gpu, output, scale);
    frame(gpu, f => picture.encode(f, output, 0));
    const png = new PNG({ width: 1280, height: 720 });
    png.data.set(await output.color.read({ mipLevel: 0, region: 'all' }));
    writeFileSync(join(dir, `scale-${scale}.png`), PNG.sync.write(png));
    for (const speed of [0, Math.PI/6]) {
      for (let i = -10; i < 60; i++) {
        if (i === 0) samples.length = 0;
        frame(gpu, f => picture.encode(measure(f), output, i/60, speed*i/60));
        await gpu.settled();
      }
      samples.sort((a,b) => a-b);
      console.log({ scale, speed, count: samples.length, medianMs: samples[Math.floor(samples.length/2)], p95Ms: samples[Math.floor(samples.length*0.95)] });
    }
    picture.dispose();
  }
  clock.dispose();
} finally { gpu.dispose(); }
