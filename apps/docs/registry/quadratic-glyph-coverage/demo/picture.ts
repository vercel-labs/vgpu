import { effect, storage, type Gpu, type Frame, type Surface, type Target } from 'vgpu';
import { glyphBuffers } from '../quadratic-glyph-coverage';
import { outline } from './outline';
import shader from './glyph.wgsl';

export async function createPicture(gpu: Gpu) {
  const {curves, bands, bounds, count} = glyphBuffers(outline);
  const points = storage(gpu,curves.byteLength,'read');
  const lists = storage(gpu,bands.byteLength,'read');
  points.write(curves);
  lists.write(bands);
  const draw = effect(gpu,shader,{set:{curves:points,bands:lists}});
  const centre = [(bounds[0]+bounds[2])/2,(bounds[1]+bounds[3])/2];
  return {
    encode(frame: Frame, output: Target | Surface, time: number) {
      const size = output.size;
      const fit = Math.min(size[0]/(bounds[2]-bounds[0]),size[1]/(bounds[3]-bounds[1]));
      const scale = fit*(0.8+0.33*(1-Math.cos(time*0.55)));
      draw.set({view:{centre,size,scale,bounds,count}});
      frame.pass(output,draw);
    },
    dispose() {
      draw.dispose();
      for (const buffer of [points,lists]) (buffer as {destroy?: () => void}).destroy?.();
    },
  };
}
