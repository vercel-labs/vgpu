import { target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { NO_ORBIT, orbitEye, type PageOrbitView } from '../../page-support/orbit';
import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import { createBezierBladeGrass } from '../bezier-blade-grass';

// A downward pitched camera looking down -Z at the curved upper edge of the patch. `orbit` turns it
// around the point that shot looks at; the default is the shot the card draws.
export function grassCamera(aspect: number, orbit: PageOrbitView = NO_ORBIT) {
  const f = 2.55;
  const pivot = [0, 0, 4.9 - 1.25 / Math.tan(0.41)] as const;
  const eye = orbitEye([0, 1.25, 4.9], pivot, orbit);
  const forward = normalize([pivot[0] - eye[0], pivot[1] - eye[1], pivot[2] - eye[2]]);
  const right = normalize([-forward[2], 0, forward[0]]);
  const up = [right[1] * forward[2] - right[2] * forward[1], right[2] * forward[0] - right[0] * forward[2], right[0] * forward[1] - right[1] * forward[0]];
  const dot = (v: readonly number[]) => v[0]! * eye[0] + v[1]! * eye[1] + v[2]! * eye[2];
  const depth = -dot(forward);
  return {
    eye: eye as readonly [number, number, number],
    // Rows: f/aspect·right, f·up, forward - 0.04 (near plane), forward (w). Column-major.
    viewProjection: new Float32Array([
      (f / aspect) * right[0]!, f * up[0]!, forward[0]!, forward[0]!,
      (f / aspect) * right[1]!, f * up[1]!, forward[1]!, forward[1]!,
      (f / aspect) * right[2]!, f * up[2]!, forward[2]!, forward[2]!,
      -(f / aspect) * dot(right), -f * dot(up), depth - 0.04, depth,
    ]),
  };
}

function normalize(v: readonly number[]) {
  const l = Math.hypot(v[0]!, v[1]!, v[2]!);
  return [v[0]! / l, v[1]! / l, v[2]! / l];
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
    orbit: { pitch: [-0.22, 0.45], zoom: [0.6, 1.5] } as const,
    encode(frame: Frame, current: Surface | Target, _time: number, dt: number, orbit: PageOrbitView = NO_ORBIT) {
      const [w, h] = current.size;
      if (w !== picture.size[0] || h !== picture.size[1]) picture.resize(current.size);
      const camera = grassCamera(w / h, orbit);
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
