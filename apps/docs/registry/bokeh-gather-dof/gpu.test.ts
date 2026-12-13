import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import { prepareShader } from '@vgpu/wgsl/prepare';
import festival from './demo/lights.wgsl';
import { radius, footprint } from './reference';
import probe from './probe.wgsl';
import { bokehGatherDofScale, bokehGatherDofCoc, createBokehGatherDof } from './bokeh-gather-dof';

const options = { size: [65, 49] as const, focusDistance: 1, focalLength: 100, aperture: 2, sensorWidth: 10 };
it('agrees with image-plane optics, including signed saturation', () => {
  for (const z of [0.2, 0.75, 1, 2, 100]) {
    expect(bokehGatherDofCoc(z, options)).toBeCloseTo(radius(z, 1, 100, 2, 10, 65, 16), 8);
  }
  expect(() => bokehGatherDofCoc(0, options)).toThrow(/depth/);
});

it('scatters foreground energy, protects focused edges and keeps far highlights out of focus', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    return ctx.skip(String(e));
  });
  try {
    const make = () => target(gpu, { size: options.size, format: 'rgba16float' });
    const color = make(), depth = make(), output = make();
    const dof = createBokehGatherDof(gpu, options);
    const draw = (expr: string) => effect(gpu, prepareShader(`
      @fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
        let dotPixel = all(vec2i(p.xy) == vec2i(32,24));
        return ${expr};
      }`));
    const optics = { size: [1152,720] as const, focusDistance: 1.05, aperture: 2 };
    const scale = bokehGatherDofScale(optics);
    expect(scale).toBeCloseTo(20,6);
    const check = effect(gpu, probe, { set: { scale } });
    const values = target(gpu, { size: [4,1], format: "rgba32float" });
    frame(gpu, f => f.pass(values,check));
    const raw = await values.color.readFloats({ mipLevel: 0, region: 'all' });
    for (const [i,z] of [0.7,2.1,1.05,0.3].entries()) {
      expect(raw[4*i]).toBeCloseTo(radius(z,1.05,50,2,36,1152,16),2);
      expect(raw[4*i+1]).toBeCloseTo(z,2);
    }
    check.dispose();
    const lights = draw('vec4f(select(0., 64., dotPixel), select(0., 1., p.x < 12.), 0., 1.)');
    const run = async (z: string) => {
      const plane = draw(`vec4f(${z})`);
      frame(gpu, f => { f.pass(color, lights); f.pass(depth, plane); dof.encode(f, color, depth, output); });
      const data = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      plane.dispose();
      expect(data.every(Number.isFinite)).toBe(true);
      return (x: number, y: number, c = 0) => data[4 * (65 * y + x) + c]!;
    };
    for (const blades of [0, 5]) {
      dof.set({ blades });
      expect(() => dof.set({ aperture: 8, focusDistance: 0 })).toThrow(/focusDistance/);
      expect(() => dof.resize([1, -1])).toThrow(/size/);
      const near = await run('select(1., 0.625, dotPixel)');
      const r = -radius(0.625, 1, 100, 2, 10, 65, 16);
      const expected = footprint(r, blades);
      let energy = 0, variance = 0, outside = 0;
      for (let y = 0; y < 49; y++) for (let x = 0; x < 65; x++) {
        const mass = near(x,y) / 64;
        const distance = Math.hypot(x-32, y-24);
        energy += mass;
        variance += mass * distance**2;
        if (distance > r+3) outside += mass;
      }
      const moment = expected.reduce((sum,p) => sum + p.mass * (p.x**2+p.y**2), 0);
      expect(energy).toBeCloseTo(1,1);
      expect(Math.abs(variance / energy - moment)).toBeLessThan(4);
      expect(outside).toBeLessThan(0.001);
    }
    const far = await run('select(2., 1., p.x < 12.)');
    expect(far(11, 24, 1)).toBe(1);
    expect(far(12, 24, 1)).toBe(0);
    expect(far(36, 24)).toBeGreaterThan(0.1);
    expect(far(46, 24)).toBe(0);
    expect((await run('1.'))(32, 24)).toBe(64);
    dof.resize([3, 3]);
    dof.dispose(); dof.dispose();
    expect(() => dof.set({})).toThrow(/disposed/);
    lights.dispose();
  } finally { gpu.dispose(); }
});

it('keeps the raw demo glow continuous between two bulbs before any lens pass', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    // Crop the 1280x720 scene to the first 96 scanlines. The sloping third
    // cord changes its nearest bulb at x = 640 + 720 * (3.5 * 0.23 - 0.12).
    const color = target(gpu, { size: [1140,96], format: 'rgba16float' });
    const scene = effect(gpu, festival, { set: { view: { size: [1280,720], depthOnly: 0 } } });
    frame(gpu, f => f.pass(color, scene));
    const data = await color.color.readFloats({ mipLevel: 0, region: 'all' });
    const left = (1140 * 80 + 1132) * 4;
    expect(data[left]).toBeGreaterThan(0.005);
    expect(Math.abs(data[left]! - data[left + 4]!)).toBeLessThan(0.002);
  } finally { gpu.dispose(); }
});
