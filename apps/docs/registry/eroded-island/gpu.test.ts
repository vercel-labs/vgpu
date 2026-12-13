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
    const visible = new Float32Array(await scene.visible.read());
    expect(visible.every((v,i) => Number.isFinite(v) && (i%4!==0 || (v>=start[i]!-1.25001 && v<=start[i]!+0.65001)))).toBe(true);
    scene.dispose();
  } finally { gpu.dispose(); }
},120000);
