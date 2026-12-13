import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { createBokehGatherDof } from './bokeh-gather-dof';

it('orders far surfaces and composites partial near coverage over hidden and visible backgrounds', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const size = [128,48] as const;
    const make = () => target(gpu, { size, format: 'rgba16float' });
    const color = make(), depth = target(gpu, { size, format: 'r16float' }), output = make();
    // Pixel scale 36: z=1.15 gives 4.70 px and z=100 saturates at 16 px.
    const lens = createBokehGatherDof(gpu, { size, focusDistance: 1, aperture: 2, focalLength: 100, sensorWidth: 128/12.96 });
    function shader(value: string) {
      return effect(gpu, prepareShader(`@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
        let x = i32(p.x);
        return ${value};
      }`));
    }
    async function render(rgb: string, z: string) {
      const image = shader(rgb), plane = shader(`vec4f(${z})`);
      frame(gpu, f => {
        f.pass(color, image);
        f.pass(depth, plane);
        lens.encode(f, color, depth, output);
      });
      const data = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      expect(data.every(Number.isFinite)).toBe(true);
      image.dispose();
      plane.dispose();
      return (x: number, c = 0) => data[(24*128+x)*4+c]!;
    }
    const edge = 'select(vec4f(0.,1.,0.,1.),vec4f(1.,0.,0.,1.),x < 64)';
    const far = await render(edge, 'select(100.,1.15,x < 64)');
    expect(far(56,1)).toBeLessThan(0.005);
    expect(far(60,1)).toBeLessThan(0.01);
    const near = await render(edge, 'select(100.,0.5,x < 64)');
    expect(near(64)).toBeGreaterThan(0.38);
    expect(near(64)).toBeLessThan(0.55);
    expect(near(68)).toBeLessThan(near(64));
    expect(near(72)).toBeLessThan(near(68));
    expect(near(82)).toBeLessThan(0.001);
    for (let x = 64; x < 80; x++) expect(near(x) + near(x,1)).toBeCloseTo(1,2);
    // An isolated red filament at the near plane must not remain sharp at
    // its original pixel. Most of the pixel should show the hidden green.
    const line = await render(edge.replace('x < 64','x == 64'), 'select(1.,0.5,x == 64)');
    expect(line(64,1)).toBeGreaterThan(0.93);
    expect(line(64)).toBeLessThan(0.06);
    lens.dispose();
  } finally { gpu.dispose(); }
});
