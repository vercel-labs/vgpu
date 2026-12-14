import { expect, it } from 'vitest';
import { init, frame, target, effect } from 'vgpu/node';
import { createDepthNormalEdgeLines, edgeLinesCombineCpu, edgeLinesDepthCpu, edgeLinesNormalCpu } from './depth-normal-edge-lines';
import coverage from './coverage-probe.wgsl';
import fixture from './probe.wgsl';

it('inks the near side and creases, not a grazing slope', async ctx => {
  const gpu = await init().catch(e => { if (process.env.VGPU_DOCKER_TEST) throw e; return ctx.skip(String(e)); });
  try {
    const make = () => target(gpu,{size:[32,16],format:'rgba16float'});
    const g = make(), colour = make(), output = make();
    const source = effect(gpu,fixture);
    const ink = createDepthNormalEdgeLines(gpu);
    expect(() => ink.set({width:4})).toThrow('width');
    expect(() => ink.set({width: 0, depth: 0})).toThrow('depth');
    expect(() => ink.set({ink: 2})).toThrow('ink');
    for (const [mode, options] of [
      [0, {}], [1, {}], [2, {width: 3}], [3, {width: 2}], [5, {}],
      [0, {ink: .5}], [0, {depth: .3}], [1, {crease: 1.1}],
      [1, {crease: .22, creaseWidth: .5}], [3, {depth: .04, taperZ: 16}],
    ] as const) {
      ink.set({width: 2, depth: .04, crease: .22, creaseWidth: .25, taperZ: 8, ink: .88, ...options});
      frame(gpu, f => {
        source.set({test:{mode:4}});
        f.pass(colour,source);
        source.set({test:{mode}});
        f.pass(g,source);
        ink.encode(f,colour,g,output);
      });
      const data = await output.color.readFloats({mipLevel:0,region:'all'});
      const raw = (x: number) => {
        if ((mode===0 || mode===5) && (x===14 || x===15))
          return edgeLinesDepthCpu([4,4,5], 'depth' in options ? options.depth : .04);
        if (mode===1 && (x===15 || x===16)) {
          const crease = 'crease' in options ? options.crease : .22;
          return ('creaseWidth' in options ? 1 : .5)*edgeLinesNormalCpu([0,0,1],[1,0,0],crease);
        }
        if (mode===3 && (x===15 || (x===14 && 'taperZ' in options))) return edgeLinesDepthCpu([16,16,17],.04);
        return 0;
      };
      for (let x=0;x<32;x++) {
        // A translated vertical edge must have two fractional shoulders, not a binary jump.
        const a = (raw(x-1)+2*raw(x)+raw(x+1))/4;
        const strength = 'ink' in options ? options.ink : .88;
        edgeLinesCombineCpu([1,.5,.25],a,strength).forEach((v,j) => expect(data[x*4+j]).toBeCloseTo(v,3));
      }
    }
    // Standalone coverage uses the same tent, independent of surface tint.
    const mask = effect(gpu,coverage,{set:{guide:g}});
    frame(gpu,f => {
      source.set({test:{mode:0}});
      f.pass(g,source);
      f.pass(output,mask);
    });
    const pixels = await output.color.readFloats({mipLevel:0,region:'all'});
    expect([13,14,15,16].map(x => pixels[x*4])).toEqual([.25,.75,.75,.25]);
    mask.dispose();
    ink.dispose();
  } finally { gpu.dispose(); }
});
