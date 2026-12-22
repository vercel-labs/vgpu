import { draw, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { NO_ORBIT, type PageOrbitView } from '../../page-support/orbit';
import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import { createGeometryClipmaps } from '../clipmap';
import shader from './terrain.wgsl';

export const TERRAIN_VIEW_TIME = 3;
export async function createTerrainView(gpu: Gpu, output: Target | Surface) {
  const scene = target(gpu, { size: output.size, format: 'rgba16float', depth: true });
  const mesh = createGeometryClipmaps(gpu);
  const terrain = draw(gpu, { shader, vertices: mesh.vertices });
  const present = createPresent(gpu);
  return {
    orbit: { mode: 'look', pitch: [-0.9, 0.3] } as const,
    encode(frame: Frame, current: Target | Surface, time: number, _deltaSeconds = 0, orbit: PageOrbitView = NO_ORBIT) {
      const [w,h] = current.size;
      if (w !== scene.size[0] || h !== scene.size[1]) scene.resize(current.size);
      terrain.set({ grid: mesh.uniform([time*4,-time*18]), view: { aspect: w/h, orbit: [orbit.yaw, orbit.pitch, orbit.zoom] } });
      frame.pass({target: scene, clear: [0.81,0.66,0.48,1]}, terrain);
      present.encode(frame,current,scene);
    },
    dispose() { terrain.dispose(); mesh.dispose(); present.dispose(); releaseTarget(scene); },
  };
}
