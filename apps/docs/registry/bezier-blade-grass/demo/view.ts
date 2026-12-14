import { target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import { createBezierBladeGrass } from '../bezier-blade-grass';

// A downward pitched camera looking down -Z at the curved upper edge of the patch.
export function grassCamera(aspect: number) {
  const y = 1.25,
    z = 4.9,
    pitch = 0.41,
    s = Math.sin(pitch),
    c = Math.cos(pitch),
    f = 2.55;
  const depth = y * s + z * c;
  return {
    eye: [0, y, z] as const,
    viewProjection: new Float32Array([
      f / aspect,
      0,
      0,
      0,
      0,
      f * c,
      -s,
      -s,
      0,
      -f * s,
      -c,
      -c,
      0,
      f * (z * s - y * c),
      depth - 0.04,
      depth,
    ]),
  };
}
export async function createGrassView(gpu: Gpu, output: Surface | Target, wind = 1.4) {
  const surface = Float32Array.from(
    { length: 65 * 65 },
    (_, i) => 0.12 * Math.sin((i % 65) * 0.16 + Math.floor(i / 65) * 0.09),
  );
  const grass = await createBezierBladeGrass(gpu, { surface, size: 12, maxBlades: 200000, wind });
  const picture = target(gpu, { size: output.size, format: 'rgba16float', depth: true });
  const present = createPresent(gpu);
  return {
    grass,
    encode(frame: Frame, current: Surface | Target, _time: number, dt: number) {
      const [w, h] = current.size;
      if (w !== picture.size[0] || h !== picture.size[1]) picture.resize(current.size);
      const camera = grassCamera(w / h);
      grass.set({ camera });
      grass.simulate(frame, dt);
      frame.pass({ target: picture, clear: [0.004, 0.018, 0.016, 1] }, (pass) => grass.draw(pass, camera));
      present.encode(frame, current, picture);
    },
    dispose() {
      present.dispose();
      grass.dispose();
      releaseTarget(picture);
    },
  };
}
