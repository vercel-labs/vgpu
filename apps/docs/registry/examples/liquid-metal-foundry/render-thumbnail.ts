import { frame, type Gpu, type Target } from 'vgpu';
import { createFoundry, foundryPose } from './foundry';

export async function renderThumbnail(gpu: Gpu, output: Target) {
  const foundry = await createFoundry(gpu);
  try {
    frame(gpu, (f) => foundry.encode(f, output, foundryPose(10)));
    await gpu.settled();
  } finally {
    foundry.dispose();
  }
}
