import { expect, it } from 'vitest';
import { init, frame, target, effect } from 'vgpu/node';
import { createDepthNormalEdgeLines, edgeLinesCombineCpu, edgeLinesDepthCpu, edgeLinesNormalCpu } from './depth-normal-edge-lines';
import fixture from './probe.wgsl';

it('inks the near side and creases, not a grazing slope', async ctx => {
  const gpu = await init().catch(e => { if (process.env.VGPU_DOCKER_TEST) throw e; return ctx.skip(String(e)); });
  try {
    const make = () => target(gpu,{size:[32,16],format:'rgba16float'});
    const g = make(), colour = make(), output = make();
    const source = effect(gpu,fixture);
    const ink = createDepthNormalEdgeLines(gpu);
    expect(() => ink.set({width:4})).toThrow('width');
    for (const mode of [0,1,2,3]) {
      frame(gpu, f => {
        source.set({test:{mode:4}});
        f.pass(colour,source);
        source.set({test:{mode}});
        f.pass(g,source);
        ink.encode(f,colour,g,output);
      });
      const data = await output.color.readFloats({mipLevel:0,region:'all'});
      for(let x=0;x<32;x++) {
        let a = 0;
        if(mode===0 && (x===14 || x===15)) a=edgeLinesDepthCpu([4,4,5],.04);
        if(mode===1 && (x===15 || x===16)) a=.5*edgeLinesNormalCpu([0,0,1],[1,0,0],.22);
        if(mode===3 && x===15) a=edgeLinesDepthCpu([16,16,17],.04);
        edgeLinesCombineCpu([1,.5,.25],a).forEach((v,j) => expect(data[x*4+j]).toBeCloseTo(v,3));
      }
    }
    ink.dispose();
  } finally { gpu.dispose(); }
});
