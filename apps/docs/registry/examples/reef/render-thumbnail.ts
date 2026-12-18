import { frame, type Gpu, type Target } from 'vgpu';
import { createReefPicture } from './demo/picture';

export async function renderThumbnail(gpu: Gpu, output: Target, options:{time?:number}={}) {
  const picture=await createReefPicture(gpu,output);
  try {
    frame(gpu,f=>picture.encode(f,output,options.time??0,0));
    await gpu.settled();
  } finally { picture.dispose(); }
}
