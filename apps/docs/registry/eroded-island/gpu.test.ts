import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { islandField } from './terrain';
import { createIsland, initial } from './island';

it('renders finite, repeatable HDR and changes the bed when rain continues', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const output = target(gpu,{size:[160,90],format:'rgba16float'});
    const scene = await createIsland(gpu,output.size);
    async function capture() {
      frame(gpu,f => scene.encode(f,output,0));
      return Promise.all([scene.landscape,scene.clouds,output].map(t => t.color.readFloats({mipLevel:0,region:'all'})));
    }
    const first = await capture(), again = await capture();
    first.forEach((a,i) => {
      expect(a.every(Number.isFinite)).toBe(true);
      expect(a.every((v,j) => v===again[i]![j])).toBe(true);
    });
    const before = new Float32Array(await scene.state.read());
    frame(gpu,f => scene.encode(f,output,0.02,{...initial,rain:0.1}));
    const after = new Float32Array(await scene.state.read());
    expect(after.every(Number.isFinite)).toBe(true);
    expect(after.some((v,i) => i%4===0 && Math.abs(v-before[i]!)>0.0001)).toBe(true);
    const start = islandField();
    const visible = await scene.visible.readFloats({mipLevel:0,region:'all'});
    expect(start.every((v,i) => i%4===0 || v===0)).toBe(true);
    expect(visible.every(Number.isFinite)).toBe(true);
    let incised = 0, fans = 0, error = 0;
    for (let i=0;i<start.length;i+=4) {
      const change = before[i]!-start[i]!;
      if (before[i]!>0 && change < -0.5) incised++;
      if (Math.abs(before[i]!)<1 && change>0.1) fans++;
      // Rendering may round to half precision but must not cap incision.
      error = Math.max(error,Math.abs(visible[i]!-after[i]!));
    }
    console.log('incised land and deposited coastal cells',incised,fans);
    expect(incised).toBeGreaterThan(100);
    expect(fans).toBeGreaterThan(20);
    expect(error).toBeLessThan(0.04);
    const shade = await scene.shade.color.readFloats({mipLevel:0,region:'all'});
    expect(shade.every(Number.isFinite)).toBe(true);
    expect(shade.some(x=>x<0.7) && shade.some(x=>x>0.9)).toBe(true);
    scene.dispose();
  } finally { gpu.dispose(); }
},120000);
