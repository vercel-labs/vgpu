import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createDepthNormalEdgeLines } from '../depth-normal-edge-lines';
import shader from './study.wgsl';

export async function createPicture(gpu: Gpu) {
  const study = effect(gpu, shader);
  const make = () => target(gpu,{size:[1,1],format:'rgba16float'});
  const geometry = make(), colour = make();
  const ink = createDepthNormalEdgeLines(gpu,{width:3, creaseWidth:.52});
  return {
    encode(frame: Frame, output: Surface | Target, time: number) {
      for (const image of [geometry,colour]) {
        if (image.size.some((s,i) => s !== output.size[i])) image.resize(output.size);
        study.set({ view: { size: [...output.size], time, normals: Number(image===geometry) } });
        frame.pass(image,study);
      }
      ink.encode(frame,colour,geometry,output);
    },
    dispose() {
      ink.dispose();
      study.dispose();
      for (const image of [geometry,colour]) (image as Target & {destroy?:()=>void}).destroy?.();
    },
  };
}
