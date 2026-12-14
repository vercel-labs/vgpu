import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { createSign, initialView } from './glowing-type';

it('renders a finite, deterministic image and moves shadows with the blocker', async context => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return context.skip(String(error));
  });
  try {
    const output = target(gpu,{size:[256,144],format:'rgba16float'});
    const sign = createSign(gpu);
    const view = initialView();
    async function draw() {
      frame(gpu, f => sign.encode(f,output,0,view));
      return output.color.readFloats({mipLevel:0,region:'all'});
    }
    const a = await draw();
    expect(a.every(Number.isFinite)).toBe(true);
    expect(a.some((v,i) => i%4===0 && v>0.9)).toBe(true);
    const b = await draw();
    expect(a.every((v,i) => v===b[i])).toBe(true);
    view.first = [0.35,0.7];
    const moved = await draw();
    // Below both silhouettes: changes here come from transported light.
    expect(moved.some((v,i) => i>=126*256*4 && Math.abs(v-a[i]!)>0.01)).toBe(true);
    output.resize([101,193]);
    expect((await draw()).every(Number.isFinite)).toBe(true);
    sign.dispose();
  } finally { gpu.dispose(); }
});
