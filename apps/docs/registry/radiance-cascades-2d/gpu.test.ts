import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import { prepareShader } from '@vgpu/wgsl/prepare';
import { createRadianceCascades2d, radianceCascades2dLevels } from './radiance-cascades-2d';
import traceShader from './passes/trace.wgsl';
import { createPicture } from './demo/picture';
import { trace } from './reference';

it('doubles probe pitch, ray count and contiguous interval length', () => {
  expect(radianceCascades2dLevels([15,8])).toEqual([
    {pitch:4,angles:8,start:0,end:4}, {pitch:8,angles:16,start:4,end:12}, {pitch:16,angles:32,start:12,end:28},
  ]);
  expect(() => radianceCascades2dLevels([1,1],3)).toThrow(/spacing/);
  expect(() => radianceCascades2dLevels([2048,2048],1)).toThrow(/size/);
});

it('measures point/wall and area/slit error against an exhaustive grid tracer', async context => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return context.skip(String(error));
  });
  try {
    const size = [40,24] as const;
    const emission = target(gpu,{size});
    const occlusion = target(gpu,{size});
    const rc = createRadianceCascades2d(gpu,{size,spacing:1});
    const output = rc.light;
    expect(() => rc.resize([0,1])).toThrow(/size/);
    expect(rc.light).toBe(output);
    for (const area of [false,true]) {
      const draw = effect(gpu,prepareShader(`
        struct Params { wall: u32 }
        @group(0) @binding(0) var<uniform> params: Params;
        @fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
          let p = vec2i(pos.xy);
          let lamp = p.x == 6 && abs(p.y-12) <= ${area ? 7 : 0};
          let wall = p.x == 20 && ${area ? 'abs(p.y-12) > 2' : 'p.y < 15'};
          return vec4f(select(0.0,1.0,select(lamp,wall,params.wall==1u)));
        }`));
      frame(gpu, f => {
        draw.set({params:{wall:0}}); f.pass(emission,draw);
        draw.set({params:{wall:1}}); f.pass(occlusion,draw);
        rc.encode(f,emission,occlusion);
      });
      const actual = await output.color.readFloats({mipLevel:0,region:'all'});
      const scene = Array.from({length:960},(_,i) => {
        const x = i%40, y = Math.floor(i/40);
        if (x === 20 && (area ? Math.abs(y-12)>2 : y<15)) return -1;
        return Number(x === 6 && Math.abs(y-12) <= (area ? 7 : 0));
      });
      const expected = trace(...size,scene);
      const errors = expected.map((v,i) => Math.abs(v-actual[4*i]!));
      const mae = errors.reduce((a,b) => a+b)/errors.length;
      const max = Math.max(...errors);
      console.log({area,mae,max});
      if (process.env.RC_MAP) console.log(JSON.stringify({spacing:1,area,scene,expected:[...expected],actual:[...actual.filter((_,i) => i%4===0)]}));
      expect(actual.every(Number.isFinite)).toBe(true);
      expect(actual[(12*40+6)*4]).toBe(1);
      expect(actual[(9*40+20)*4]).toBe(0);
      expect(mae).toBeLessThan(area ? 0.025 : 0.005);
      expect(max).toBeLessThan(area ? 0.11 : 0.08);
      if (!area) {
        // Probe (4.5,11.5) points just below +x, reaching the source at (6,12).
        // A direction permutation disappears in the full-circle integral.
        const rays = target(gpu,{size:[40,24*8],format:'rgba16float'});
        const empty = target(gpu,{size});
        const probe = effect(gpu,traceShader,{set:{emission,occlusion,field:empty,
          level:{pitch:1,start:0,end:4,angles:8,rows:24,scale:1,coverage:0}}});
        frame(gpu,f => f.pass(rays,probe));
        const data = await rays.color.readFloats({mipLevel:0,region:'all'});
        expect(data[(11*40+4)*4]).toBe(1);
        expect(data[(35*40+4)*4]).toBe(0);
        probe.dispose();
      }
      // Exercise the pooled hit mask at both practical pitches, not only the
      // one-pixel accuracy mode. Keep source and wall checks at native size.
      for (const spacing of [4,8]) {
        const coarse = createRadianceCascades2d(gpu,{size,spacing});
        frame(gpu, f => coarse.encode(f,emission,occlusion));
        const texels = await coarse.light.color.readFloats({mipLevel:0,region:'all'});
        expect(texels.every(Number.isFinite)).toBe(true);
        expect(texels[(12*40+6)*4]).toBe(1);
        expect(texels[(9*40+20)*4]).toBe(0);
        const error = expected.map((v,i) => Math.abs(v-texels[4*i]!));
        const mean = error.reduce((a,b) => a+b)/error.length;
        console.log({area,spacing,mean,peak:Math.max(...error)});
        if (spacing === 4 && process.env.RC_MAP) {
          const actual = Array.from(texels.filter((_,i) => i%4 === 0));
          console.log(JSON.stringify({spacing,area,scene,expected:[...expected],actual}));
        }
        expect(mean).toBeLessThan(area ? 0.12 : 0.04);
        coarse.dispose();
      }
      draw.dispose();
    }
    rc.dispose();
    expect(() => rc.light).toThrow(/disposed/);
  } finally { gpu.dispose(); }
});

it('keeps the light between the moving lamps stable', async context => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return context.skip(String(error));
  });
  try {
    const picture = await createPicture(gpu);
    const output = target(gpu,{size:[384,256],format:'rgba16float'});
    let previous: Float32Array | undefined;
    let peak = 0;
    for (let i=0;i<24;i++) {
      frame(gpu,f => picture.encode(f,output,i/60));
      const pixels = await output.color.readFloats({mipLevel:0,region:'all'});
      // Empty space inside the ring, clear of both moving silhouettes.
      if (previous) for (let y=80;y<176;y++) for (let x=168;x<216;x++) {
        const k = (y*384+x)*4;
        peak = Math.max(peak,Math.abs(pixels[k]!-previous[k]!));
      }
      previous = pixels;
    }
    expect(peak).toBeLessThan(0.04);
    picture.dispose();
  } finally { gpu.dispose(); }
}, 60000);

it('composites a fractional edge once even when two steps visit it', async context => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return context.skip(String(error));
  });
  try {
    const size = [2,1] as const;
    const emission = target(gpu,{size,format:'rgba16float'});
    const empty = target(gpu,{size});
    const rays = target(gpu,{size:[2,8],format:'rgba16float'});
    const draw = effect(gpu,prepareShader(`
      @fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
        return select(vec4f(0.25,0,0,0.25),vec4f(0,0,1,1),p.x >= 1.0);
      }`));
    const probe = effect(gpu,traceShader,{set:{emission,occlusion:empty,field:empty}});
    for (const coverage of [0,1]) {
      probe.set({level:{pitch:1,start:0,end:2,angles:8,rows:1,scale:1,coverage}});
      frame(gpu,f => { f.pass(emission,draw); f.pass(rays,probe); });
      const data = await rays.color.readFloats({mipLevel:0,region:'all'});
      // The first ray samples red twice before it reaches opaque blue.
      expect(Array.from(data.slice(0,4))).toEqual([0.25,0,coverage ? 0.75 : 0,0]);
    }
    probe.dispose();
    draw.dispose();
  } finally { gpu.dispose(); }
});
