import { NO_ORBIT, type PageOrbitView } from '../../page-support/orbit';
import { draw, geometry, target, type Gpu, type Surface, type Target, type Frame } from 'vgpu';
import { createPresent } from '../../thumbnail-support/present';
import { releaseTarget } from '../../page-support/release-target';
import { meshCurvature } from '../suggestive-contours';
import shader from './ring.wgsl';

// A periodic grid without duplicate seam vertices: the normal and tensor fits
// both need the entire fan of triangles around each sample.
function ring(gpu: Gpu) {
  const rows = 192,
    cols = 64,
    xyz: number[] = [],
    indices: number[] = [];
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      const a = (2 * Math.PI * i) / rows,
        b = (2 * Math.PI * j) / cols;
      const tube = 0.43 + 0.085 * Math.cos(9 * a + 2 * b),
        radius = 1 + 0.09 * Math.sin(5 * a) + tube * Math.cos(b);
      xyz.push(radius * Math.cos(a), radius * Math.sin(a), 0.18 * Math.sin(4 * a) + tube * Math.sin(b));
      const x = i * cols,
        y = ((i + 1) % rows) * cols,
        k = (j + 1) % cols;
      indices.push(x + j, y + j, y + k, x + j, y + k, x + k);
    }
  const data = new Float32Array(rows * cols * 18);
  meshCurvature(xyz, indices).forEach(({ normal, u, v, k1, k2, derivative }, i) => {
    data.set([...xyz.slice(3 * i, 3 * i + 3), ...normal, ...u, k1, ...v, k2, ...derivative], 18 * i);
  });
  return geometry(gpu, {
    indices: new Uint16Array(indices),
    buffers: [
      {
        data,
        attributes: {
          point: 'float32x3',
          normal: 'float32x3',
          first: 'float32x4',
          second: 'float32x4',
          tensor: 'float32x4',
        },
      },
    ],
  });
}
export async function createView(gpu: Gpu, output: Target | Surface) {
  const mesh = ring(gpu);
  const scene = target(gpu, { size: output.size, format: 'rgba8unorm', depth: true, msaa: 4 });
  const lines = draw(gpu, { geometry: mesh, shader });
  const present = createPresent(gpu);
  return {
    orbit: { pitch: [-1.2, 0.9], zoom: [0.6, 1.5] } as const,
    encode(frame: Frame, current: Target | Surface, time: number, _deltaSeconds = 0, orbit: PageOrbitView = NO_ORBIT) {
      const [width, height] = current.size;
      if (width !== scene.size[0] || height !== scene.size[1]) scene.resize(current.size);
      lines.set({ camera: { angle: 0.22 * time + 0.27, aspect: width / height, orbit: [orbit.yaw, orbit.pitch, orbit.zoom] } });
      frame.pass({ target: scene, clear: [0.96, 0.94, 0.89, 1] }, (pass) => {
        pass.draw(lines);
      });
      present.encode(frame, current, scene);
    },
    dispose() {
      present.dispose();
      lines.dispose();
      mesh.destroy();
      releaseTarget(scene);
    },
  };
}
