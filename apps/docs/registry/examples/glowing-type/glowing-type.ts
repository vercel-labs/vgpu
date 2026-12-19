import { effect, sampler, storage, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { glyphBuffers } from '../../quadratic-glyph-coverage/quadratic-glyph-coverage';
import { createJumpFlood } from '../../jump-flood/jump-flood';
import { createRadianceCascades2d } from '../../radiance-cascades-2d/radiance-cascades-2d';
import { createPyramidBloom } from '../../pyramid-bloom/pyramid-bloom';
import { outline } from './outline';
import lettersShader from './passes/letters.wgsl';
import lampsShader from './passes/lamps.wgsl';
import discsShader from './passes/discs.wgsl';
import scatterShader from './passes/scatter.wgsl';
import fogShader from './passes/fog.wgsl';

type Point = [number,number];
export function initialView() {
  return { zoom:1, density:1.6, pan:[0,0] as Point, first:[0.29,0.76] as Point, second:[0.72,0.27] as Point };
}
export type SignView = ReturnType<typeof initialView>;

export function createSign(gpu:Gpu) {
  const data = glyphBuffers(outline);
  const curves = storage(gpu,data.curves.byteLength,'read');
  const bands = storage(gpu,data.bands.byteLength,'read');
  curves.write(data.curves); bands.write(data.bands);
  const {bounds,count} = data;
  const size = [1,1] as const;
  const letters = target(gpu,{size,format:'rgba8unorm'});
  const emission = target(gpu,{size,format:'rgba16float'});
  const occlusion = target(gpu,{size,format:'rgba16float'});
  const flood = createJumpFlood(gpu,{size});
  const rc = createRadianceCascades2d(gpu,{size,spacing:4,emissionCoverage:true});
  const bloom = createPyramidBloom(gpu,{size:[4,4],levels:5});
  const linear = sampler(gpu,{minFilter:'linear',magFilter:'linear'});
  const text = effect(gpu,lettersShader,{label:'letters',set:{curves,bands}});
  const lamps = effect(gpu,lampsShader,{label:'lamps',set:{letters}});
  const walls = effect(gpu,discsShader,{label:'discs'});
  const rows = target(gpu,{size,format:'rgba16float'});
  const diffuse = target(gpu,{size,format:'rgba16float'});
  const horizontal = effect(gpu,scatterShader,{label:'scatter-x',set:{linear,axis:[1,0]}});
  const vertical = effect(gpu,scatterShader,{label:'scatter-y',set:{linear,axis:[0,1],light:rows}});
  const show = effect(gpu,fogShader,{label:'fog',set:{linear,emit:emission,discs:occlusion}});
  return {
    encode(frame:Frame, output:Target | Surface, time:number, view:SignView) {
      const fit = Math.min(1,2048/Math.max(...output.size));
      const w = Math.max(4,Math.round(output.size[0]*fit));
      const h = Math.max(4,Math.round(output.size[1]*fit));
      const size:Point = [w,h];
      letters.resize(size); emission.resize(size); occlusion.resize(size);
      flood.resize(size); rc.resize(size);
      const scale = Math.min(w*0.79/(bounds[2]-bounds[0]),h*0.62/(bounds[3]-bounds[1]))*view.zoom;
      const centre = [(bounds[0]+bounds[2])/2-view.pan[0]*w/scale,(bounds[1]+bounds[3])/2+view.pan[1]*h/scale];
      text.set({view:{bounds,count,centre,scale,size}});
      frame.pass(letters,text);
      flood.encode(frame,letters);
      lamps.set({field:flood.distance,lamp:{width:Math.max(2.0,scale*0.011)}});
      frame.pass(emission,lamps);
      // Keep the initial discs close to the letters on portrait displays.
      const point = ([x,y]:Point) => [x*w,h/2+(y-0.5)*Math.min(w,h)];
      walls.set({discs:{first:point(view.first),second:point(view.second),radius:0.078*Math.min(w,h)}});
      frame.pass(occlusion,walls);
      rc.encode(frame,emission,occlusion);
      rows.resize([Math.ceil(w/4),h]);
      diffuse.resize([Math.ceil(w/4),Math.ceil(h/4)]);
      horizontal.set({light:rc.light});
      frame.pass(rows,horizontal);
      frame.pass(diffuse,vertical);
      bloom.resize(size);
      bloom.encodeBloom(frame,emission);
      show.set({glow:bloom.texture,light:diffuse,field:flood.distance,air:{size,time,density:view.density,bloomScale:bloom.scale}});
      frame.pass(output,show);
    },
    dispose() {
      for (const pass of [show,vertical,horizontal,walls,lamps,text]) pass.dispose();
      bloom.dispose(); rc.dispose(); flood.dispose();
      for (const buffer of [curves,bands]) (buffer as {destroy?:()=>void}).destroy?.();
      for (const image of [letters,emission,occlusion,rows,diffuse]) image.color.destroy();
    },
  };
}
