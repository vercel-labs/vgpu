import { frame, type Gpu, type Target } from 'vgpu';
import { createSign, initialView } from './glowing-type';

export async function renderThumbnail(gpu: Gpu, output: Target, options: {time?:number} = {}) {
  const sign = createSign(gpu);
  try {
    frame(gpu, f => sign.encode(f,output,options.time ?? 0,initialView()));
    await gpu.settled();
  } finally { sign.dispose(); }
}
