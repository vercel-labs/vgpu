import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { createRadianceCascades2d } from './radiance-cascades-2d';
import { trace } from './reference';

// Read back the actual binary inputs for the independent cell traversal.
const fixture = prepareShader(`
  struct Shape { scene: u32, wall: u32, thickness: f32 }
  @group(0) @binding(0) var<uniform> shape: Shape;
  @fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
    let p = floor(pos.xy);
    var filled = distance(pos.xy, vec2f(20,32)) < 3.0;
    if (shape.wall != 0u) {
      let slope = select(0.0, 0.577, shape.scene == 2u);
      let offset = p.x-48.0-slope*(p.y-32.0);
      let halfWidth = shape.thickness*0.5;
      filled = abs(offset) < halfWidth || (shape.thickness >= 4.0 && offset == -halfWidth);
      if (shape.scene == 0u) {
        let box = all(p >= vec2f(44,20)) && all(p < vec2f(52,28));
        filled = box || (p.x-p.y == 26.0 && p.y > 34.0 && p.y < 58.0);
      }
    }
    return vec4f(select(0.0,1.0,filled));
  }
`);

it('bounds disc halo and transmission behind full-height walls', async context => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return context.skip(String(error));
  });
  try {
    const size = [96,64] as const;
    const lamp = target(gpu,{size});
    const mask = target(gpu,{size});
    const draw = effect(gpu,fixture);
    const read = {mipLevel:0, region:'all'} as const;
    for (const [scene,thickness] of [[0,1],[1,1],[2,2],[1,4],[2,4],[1,8],[2,8],[1,12],[2,12],[1,16],[2,16]] as const) {
      frame(gpu, f => {
        draw.set({shape:{scene, thickness, wall:0}});
        f.pass(lamp,draw);
        draw.set({shape:{scene, thickness, wall:1}});
        f.pass(mask,draw);
      });
      const emission = await lamp.color.readFloats(read);
      const walls = await mask.color.readFloats(read);
      const cells = Array.from({length:96*64},(_,i) => emission[4*i]! - walls[4*i]!);
      const exact = trace(...size,cells,512);
      for (const spacing of thickness > 2 ? [4] : [1,2,4,8]) {
        const rc = createRadianceCascades2d(gpu,{size,spacing});
        frame(gpu, f => rc.encode(f,lamp,mask));
        const image = await rc.light.color.readFloats(read);
        rc.dispose();
        let peak = 0, halo = 0, leak = 0, lit = 0;
        for (const [i,expected] of exact.entries()) {
          if (cells[i] !== 0) continue;
          const value = image[4*i]!;
          const x = i%96, y = Math.floor(i/96);
          const error = value-expected;
          halo = Math.max(halo,error);
          if (Math.hypot(x-19.5,y-31.5) >= 5) peak = Math.max(peak,Math.abs(error));
          if (expected === 0) leak = Math.max(leak,value);
          if (x === 36 && y >= 28 && y < 36) lit += value/8;
        }
        console.log(JSON.stringify({scene,thickness,spacing,halo,peak,leak,lit}));
        if (scene === 0 && (spacing === 2 || spacing === 4)) {
          expect.soft(halo).toBeLessThan(0.15);
          expect.soft(peak).toBeLessThan(0.16);
        }
        if (scene !== 0) expect.soft(leak).toBeLessThan(thickness >= 12 ? 0.001 : 0.006);
        expect.soft(lit).toBeGreaterThan(0.01);
      }
    }
  } finally { gpu.dispose(); }
}, 60000);
