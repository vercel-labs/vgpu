import { effect, storage, type Gpu, type Frame, type Surface, type Target } from 'vgpu';
import { blockCloudLayerCluster as cluster, blockCloudLayerPack } from '../block-cloud-layer';
import { NO_ORBIT, type PageOrbitView } from '../../page-support/orbit';
import cloud from './cloud.wgsl';
export async function createPicture(gpu: Gpu, _out: Target | Surface) {
  const data = blockCloudLayerPack([
    ...cluster([-5, 3, -15], [10, 3, 4]),
    ...cluster([5, 5, -19], [11, 4, 5]),
    ...cluster([12, 1, -29], [12, 2, 5], [-0.2, 0, 0]),
    ...cluster([-15, 8, -24], [16, 5, 4]),
    ...cluster([-4, 1, -31], [8, 2, 3], [0.14, 0, 0]),
  ]);
  const boxes = storage(gpu, data.byteLength, 'read');
  boxes.write(data);
  const draw = effect(gpu, cloud, { set: { boxes } });
  return {
    orbit: { pitch: [-0.2, 0.55], zoom: [0.5, 1.6] } as const,
    encode(f: Frame, out: Target | Surface, time: number, _deltaSeconds = 0, orbit: PageOrbitView = NO_ORBIT) {
      draw.set({ view: [...out.size, Math.sin(time * 0.18) * 6, 0], orbit: [orbit.yaw, orbit.pitch, orbit.zoom] });
      f.pass(out, draw);
    },
    dispose() {
      draw.dispose();
      // The owning GPU releases the storage buffer.
    },
  };
}
