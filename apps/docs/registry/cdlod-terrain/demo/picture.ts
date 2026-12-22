import { draw, geometry, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import type { PageOrbitView } from '../../page-support/orbit';
import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import { selectCdlod } from '../cdlod';
import shader from './terrain.wgsl';

export const THUMB_TIME = 3;
const depth = 6;

export async function createCdlodView(gpu: Gpu, output: Surface | Target) {
  const scene = target(gpu, { size: output.size, format: 'rgba16float', depth: true });
  const data = new Float32Array(4 ** depth * 6);
  // Compatibility devices can expose zero vertex-stage storage bindings.
  const patches = geometry(gpu, {
    vertexCount: 6 * 4 * 4,
    buffers: [
      {
        data,
        stepMode: 'instance',
        attributes: { origin: 'float32x2', side: 'float32', level: 'float32', band: 'float32x2' },
      },
    ],
  });
  const terrain = draw(gpu, { shader, geometry: patches });
  const present = createPresent(gpu);
  return {
    // Drag turns the overview and tilts it; the tilt range keeps the terrain readable as a map.
    orbit: { pitch: [-0.44, 0.6], zoom: [0.45, 1.6] } as const,
    encode(frame: Frame, current: Surface | Target, time: number, _delta?: number, orbit?: PageOrbitView) {
      const [w, h] = current.size;
      if (w !== scene.size[0] || h !== scene.size[1]) scene.resize(current.size);
      // Observe the moving LOD center from above, independently of the selection camera.
      const eye = [190 * Math.sin(time * 0.37), 28, 100 * Math.cos(time * 0.47)] as const;
      const selected = selectCdlod(eye, 1024, depth, [-16, 16]);
      selected.forEach(({ x, z, size, level, band }, i) => data.set([x, z, size, level, ...band], 6 * i));
      patches.buffers[0]!.write(data.subarray(0, selected.length * 6));
      terrain.set({
        view: { eye: [...eye], aspect: w / h, heading: orbit?.yaw ?? 0, tilt: 0.56 + (orbit?.pitch ?? 0), zoom: orbit?.zoom ?? 1 },
      });
      frame.pass({ target: scene, clear: [0.01, 0.02, 0.04, 1] }, (pass) => {
        pass.draw(terrain, { instances: selected.length });
      });
      present.encode(frame, current, scene);
    },
    dispose() {
      terrain.dispose();
      patches.destroy();
      present.dispose();
      releaseTarget(scene);
    },
  };
}
