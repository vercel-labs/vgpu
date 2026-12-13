/** GPU pass timestamps in separate submissions. Depth fixtures and readbacks are not timed. */
import { prepareShader } from '@vgpu/wgsl/prepare';
import { effect, frame, init, target, timer, type Frame, type Target } from 'vgpu/node';

const { importBundled } = await import(new URL('../../thumbnail-support/bundle-module.mjs', import.meta.url).href);
const { createBokehGatherDof } = await importBundled(new URL('../bokeh-gather-dof.ts', import.meta.url), 'dof-timing') as typeof import('../bokeh-gather-dof');
const gpu = await init({ requiredFeatures: ['timestamp-query'] });
try {
  const size = [1280,720] as const;
  const make = () => target(gpu, { size, format: 'rgba16float' });
  const color = make(), depth = make(), output = make();
  const dof = createBokehGatherDof(gpu, { size, focusDistance: 2, aperture: 2.8 });
  const clock = timer(gpu);
  let total = 0;
  const data: number[] = [];
  clock.onResults(times => {
    total += times.pass!;
    data.push(times.pass!);
  });
  // Typical: a quarter near (1.5 m), half in focus and a quarter distant (8 m).
  for (const [name, expr, aperture] of [
    ['sharp','2.0',2.8],
    ['mixed','select(select(2., 8., p.x >= 960.), 1.5, p.x < 320.)',2.8],
    ['full far','100.',1.4],
    ['full near','0.5',1.4],
  ] as const) {
    dof.set({ aperture });
    const fill = effect(gpu, prepareShader(`@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
      return vec4f(${expr});
    }`));
    frame(gpu, f => {
      f.pass({ target: color, clear: [1,0.5,0.25,1] }, () => {});
      f.pass(depth, fill);
      dof.encode(f, color, depth, output);
    });
    await gpu.settled();
    const frames: number[] = [];
    for (let i = -10; i < 60; i++) {
      total = 0;
      data.length = 0;
      const passes: (() => void)[] = [];
      frame(gpu, f => {
        f.pass = ((dest: Target, body: Parameters<Frame['pass']>[1]) => {
          passes.push(() => frame(gpu, one => one.pass({ target: dest, timer: clock.span('pass') }, body)));
        }) as Frame['pass'];
        dof.encode(f, color, depth, output);
      });
      for (const pass of passes) {
        pass();
        await gpu.settled();
      }
      if (data.length !== passes.length || !Number.isFinite(total)) throw Error('Missing GPU timestamps');
      if (i >= 0) frames.push(total);
    }
    frames.sort((a,b) => a-b);
    console.log(name, 'median ms', frames[30], 'p95', frames[57], 'mean', frames.reduce((a,b) => a+b)/60);
    fill.dispose();
  }
  dof.dispose();
  clock.dispose();
} finally { gpu.dispose(); }
