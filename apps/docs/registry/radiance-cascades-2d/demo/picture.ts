import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createRadianceCascades2d } from '../radiance-cascades-2d';
import scene from './scene.wgsl';
import show from './show.wgsl';

export async function createPicture(gpu: Gpu) {
  const emission = target(gpu,{size:[1,1],format:'rgba16float'});
  const occlusion = target(gpu,{size:[1,1]});
  const draw = effect(gpu,scene);
  const view = effect(gpu,show);
  const rc = createRadianceCascades2d(gpu,{size:[1,1], spacing:4, emissionCoverage:true});
  return {
    encode(frame: Frame, output: Surface | Target, time: number) {
      const [w,h] = output.size;
      const scale = Math.min(1, 2048/Math.max(w,h));
      const size = [Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale))] as const;
      emission.resize(size);
      occlusion.resize(size);
      rc.resize(size);
      draw.set({scene:{wall:0,aspect:w/h,time}});
      frame.pass(emission,draw);
      draw.set({scene:{wall:1,aspect:w/h,time}});
      frame.pass(occlusion,draw);
      rc.encode(frame,emission,occlusion);
      view.set({light:rc.light});
      frame.pass(output,view);
    },
    dispose() {
      view.dispose(); draw.dispose(); rc.dispose();
      emission.color.destroy(); occlusion.color.destroy();
    },
  };
}
