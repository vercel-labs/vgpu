import { compute, effect, storage, type Frame, type Gpu, type StorageBuffer, type Surface, type Target } from 'vgpu';
import { NO_ORBIT, orbitEye, type PageOrbitOptions, type PageOrbitView } from '../../page-support/orbit';
import { subsurfaceMedium } from '../random-walk-subsurface';
import balls from './balls.wgsl';
import picture from './view.wgsl';

type V = [number, number, number];
const PIVOT: V = [0, 0.3, 0];
const EYE: V = [0, 3.1, 5.3];
/** Paths per pixel after which the picture is left alone. */
const ENOUGH = 1024;

/** How far light goes in each ball, left to right, as a share of its radius. */
const DISTANCES = [0.004, 0.05, 0.15, 0.4, 1];

const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s];
const unit = (a: V) => scale(a, 1 / Math.hypot(...a));

export async function createView(gpu: Gpu, _output?: Target | Surface) {
  const media = DISTANCES.map((d) =>
    subsurfaceMedium({ colour: [0.86, 0.4, 0.17], radius: [0.44 * d, 0.22 * d, 0.12 * d] })
  );
  const trace = compute(gpu, balls);
  const show = effect(gpu, picture);
  await trace.compile();
  let mean: (StorageBuffer & { destroy?: () => void }) | undefined;
  let [size, eye]: [[number, number], V] = [[0, 0], EYE];
  let index = 0;
  return {
    orbit: { pitch: [-0.18, 0.9], zoom: [0.55, 1.6] } satisfies PageOrbitOptions,
    encode(frame: Frame, output: Target | Surface, _time = 0, _delta = 0, orbit: PageOrbitView = NO_ORBIT) {
      if (output.size[0] !== size[0] || output.size[1] !== size[1]) {
        size = [output.size[0], output.size[1]];
        mean?.destroy?.();
        mean = storage(gpu, 16 * size[0] * size[1]);
        index = 0;
      }
      const next = orbitEye(EYE, PIVOT, orbit) as V;
      if (next.some((x, i) => Math.abs(x - eye[i]!) > 1e-5)) {
        eye = next;
        index = 0;
      }
      if (index < ENOUGH) {
        const forward = unit([PIVOT[0] - eye[0], PIVOT[1] - eye[1], PIVOT[2] - eye[2]]);
        const right = unit(cross(forward, [0, 1, 0]));
        // Wide enough for all five balls, whatever the shape of the picture.
        const spread = Math.max(0.92, 0.5 * (size[0] / size[1]));
        const up = scale(cross(right, forward), spread);
        trace.set({ mean, view: { eye, index, right: scale(right, spread), up, forward, size, media } });
        frame.computePass({ label: 'random-walk-subsurface' }, (p) =>
          p.dispatch(trace, Math.ceil(size[0] / 8), Math.ceil(size[1] / 8))
        );
        index++;
      }
      show.set({ mean, picture: { width: size[0], encode: output.format.endsWith('-srgb') ? 0 : 1 } });
      frame.pass(output, show);
    },
    dispose() {
      trace.dispose();
      show.dispose();
      mean?.destroy?.();
    },
  };
}
