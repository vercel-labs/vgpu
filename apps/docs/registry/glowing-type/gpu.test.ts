import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { createSign, initialView } from './glowing-type';

it('keeps fog stable during a pan and moves shadows with the blocker', async context => {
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
    // Pan one pixel per frame with frozen mist. Compare the stationary fog above
    // the letters, excluding the silhouette and rim of the upper disc.
    let previous = a;
    let peak = 0;
    for (let step=1;step<=8;step++) {
      view.pan = [step/256,0];
      const pan = await draw();
      for (let y=0;y<36;y++) for (let x=32;x<160;x++) {
        const i = (y*256+x)*4;
        peak = Math.max(peak,Math.abs(pan[i]!-previous[i]!));
      }
      previous = pan;
    }
    expect(peak).toBeLessThan(0.04);
    view.pan = [0,0];
    view.first = [0.35,0.7];
    const moved = await draw();
    // Below both silhouettes: changes here come from transported light.
    expect(moved.some((v,i) => i>=126*256*4 && Math.abs(v-a[i]!)>0.01)).toBe(true);
    // Replay the diagonal pan from the browser capture at its native size.
    // Track the patch just above the z across the same probe boundaries.
    output.resize([960,600]);
    view.first = initialView().first;
    let last: number | undefined;
    let jump = 0;
    for (let i=16;i<=30;i++) {
      const t = Math.sin(i*Math.PI/150);
      view.pan = [95*t/960,20*t/600];
      const image = await draw();
      const x = 583+Math.round(95*t), y = 216+Math.round(20*t);
      let mean = 0;
      for (let v=y;v<y+8;v++) for (let u=x;u<x+8;u++) mean += image[(v*960+u)*4]!/64;
      if (last !== undefined) jump = Math.max(jump, Math.abs(mean-last));
      last = mean;
    }
    expect(jump).toBeLessThan(0.04);
    output.resize([101,193]);
    expect((await draw()).every(Number.isFinite)).toBe(true);
    sign.dispose();
  } finally { gpu.dispose(); }
}, 60000);
