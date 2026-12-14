import { expect, it } from 'vitest';
import { init, frame, target, effect } from 'vgpu/node';
import * as shape from './stylised-highlight-shapes';
import shader from './probe.wgsl';

it('matches each field transform, the composed direction and filtered boundary', async ctx => {
  expect(shape.highlightTranslateCpu([0,0,1],[.75,0])).toEqual([.6,0,.8]);
  expect(() => shape.highlightShapeUniform({scale:[2,0]})).toThrow('scale');
  const p = shape.highlightShapeUniform({shift:[.15,-.12],angle:.3,split:[.1,.07],scale:[.4,.15],square:.7});
  const gpu = await init().catch(e => { if (process.env.VGPU_DOCKER_TEST) throw e; return ctx.skip(String(e)); });
  try {
    const out = target(gpu,{size:[64,10],format:'rgba32float'});
    const pass = effect(gpu,shader);
    frame(gpu,f => f.pass(out,pass));
    const data = await out.color.readFloats({mipLevel:0,region:'all'});
    // Parallel tangent at a pole, strict step, collapsed scale and opposite directions.
    expect(Array.from(data.slice(8*256,8*256+4))).toEqual([1,0,0,0]);
    expect(Array.from(data.slice(9*256,9*256+4))).toEqual([0,0,-1,1]);
    for(let i=0;i<64;i++) {
      const x = i/32-1, len = Math.hypot(x,.25,1);
      const h: [number,number,number] = [x/len,.25/len,1/len];
      const values = [shape.highlightTranslateCpu(h,p.shift),shape.highlightRotateCpu(h,p.angle),
        shape.highlightScaleCpu(h,p.scale),shape.highlightSplitCpu(h,p.split),
        shape.highlightSquareCpu(h,p.square),shape.highlightHalfVectorCpu(h,p),
        shape.highlightLocalCpu([0,0,1],[0,1,1],h,[0,0,1]),
        shape.highlightLocalAutoCpu([0,1,0],h,[0,1,0])];
      values.forEach((v,j) => {
        const mask = shape.highlightMaskCpu(.93+i*.001,.04,.02);
        [...v,mask].forEach((k,c) => expect(data[4*(j*64+i)+c]).toBeCloseTo(k,4));
      });
    }
  } finally { gpu.dispose(); }
});
