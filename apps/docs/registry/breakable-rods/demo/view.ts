import { draw, effect, geometry, sampler, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { NO_ORBIT, type PageOrbitOptions, type PageOrbitView } from '../../page-support/orbit';
import { breakableRodsSkin, createBreakableRods } from '../breakable-rods';
import bambooShader from './bamboo.wgsl';
import castShader from './cast.wgsl';
import groundShader from './ground.wgsl';
import showShader from './show.wgsl';
import { sawn, tower } from './tower';

const STEP = 1 / 60;
/** When each quarter is sawn through, seconds, and how long before a new tower stands there. */
const CUTS = [1.2, 2.3, 3.1, 3.5], ROUND = 11;

export async function createView(gpu: Gpu, output: Target | Surface) {
  const { points, counts } = tower();
  const rods = await createBreakableRods(gpu, { points, counts, tie: 0.028, overhang: 1.3, span: 14, gap: 0.045 });
  const skin = breakableRodsSkin(points, counts, { sides: 10, shape: (rod, along) => 1 + 0.16 * Math.exp(-(((((along / 5 + rod * 0.618) % 1) - 0.5) * 9) ** 2)) });
  // For the shader: a tone per rod, the place along it, and the way around it.
  const rodOf = counts.flatMap((count, rod) => Array.from({ length: count }, (_, i) => [rod, i] as const));
  const looks = Float32Array.from({ length: 3 * skin.pieces.length }, (_, i) => {
    const v = Math.floor(i / 3), [rod, along] = rodOf[skin.pieces[v]! >> 2]!, angle = ((v % 10) / 10) * 2 * Math.PI;
    return [(rod * 0.618) % 1, along + ((Math.floor(v / 10) % 3) - 1) / 2, Math.cos(angle)][i % 3]!;
  });
  const mesh = geometry(gpu, { indices: skin.indices, buffers: [
    { data: skin.offsets, attributes: { offset: { format: 'float32x3', location: 0 } } },
    { data: skin.across, attributes: { across: { format: 'float32x3', location: 1 } } },
    { data: skin.strides, attributes: { stride: { format: 'float32x3', location: 2 } } },
    { data: skin.pieces, attributes: { piece: { format: 'uint32', location: 3 } } },
    { data: looks, attributes: { look: { format: 'float32x3', location: 4 } } },
  ] });
  const depths = target(gpu, { size: [2048, 2048], format: 'rgba16float', depth: true });
  const scene = target(gpu, { size: output.size, format: 'rgba8unorm', depth: true, msaa: true });
  const nearest = sampler(gpu, { minFilter: 'nearest', magFilter: 'nearest' });
  const cast = draw(gpu, { shader: castShader, geometry: mesh, depth: { compare: 'less', write: true }, set: { shown: rods.shown } });
  const bamboo = draw(gpu, { shader: bambooShader, geometry: mesh, depth: { compare: 'less', write: true }, set: { shown: rods.shown, depths, nearest } });
  const ground = draw(gpu, { shader: groundShader, vertices: 3, depth: { compare: 'always', write: false }, set: { depths, nearest } });
  const show = effect(gpu, showShader);
  let owed = 0, age = 0;
  function step(frame: Frame) {
    const before = age;
    age += STEP;
    if (age > ROUND) { rods.reset(); age = 0; }
    else if (CUTS.some((at) => before < at && age >= at)) rods.strength.write(sawn(points, CUTS.filter((at) => age >= at).length));
    rods.encode(frame, STEP);
  }
  return {
    orbit: { pitch: [-0.12, 0.8], zoom: [0.5, 1.6] } satisfies PageOrbitOptions,
    step,
    encode(frame: Frame, out: Target | Surface, _time: number, delta = 0, orbit: PageOrbitView = NO_ORBIT) {
      owed = Math.min(owed + delta, 3 * STEP);
      for (; owed >= 0.999 * STEP; owed -= STEP) step(frame);
      if (scene.size[0] !== out.size[0] || scene.size[1] !== out.size[1]) scene.resize(out.size);
      const aspect = out.size[0] / out.size[1], yaw = 0.52 + orbit.yaw, pitch = 0.09 + orbit.pitch, away = 8.6 * orbit.zoom * Math.max(1, 0.95 / aspect);
      const forward = [-Math.cos(pitch) * Math.sin(yaw), -Math.sin(pitch), -Math.cos(pitch) * Math.cos(yaw)], right = [Math.cos(yaw), 0, -Math.sin(yaw)];
      const up = [-Math.sin(pitch) * Math.sin(yaw), Math.cos(pitch), -Math.sin(pitch) * Math.cos(yaw)];
      const eye = [0.25, 1.62, 0].map((v, a) => v - away * forward[a]!);
      eye[1] = Math.max(eye[1]!, 0.1);
      const fade = Math.min(1, age / 0.35, (ROUND - age) / 0.35);
      const view = { eye, focal: 4.2, right, aspect, up, fade, forward, pad: 0 };
      frame.pass({ target: depths, clear: [100, 0, 0, 1] }, cast);
      ground.set({ view });
      bamboo.set({ view });
      frame.pass({ target: scene, clear: [0, 0, 0, 1] }, (pass) => { pass.draw(ground); pass.draw(bamboo); });
      show.set({ image: scene });
      frame.pass(out, show);
    },
    dispose() {
      for (const item of [rods, cast, bamboo, ground, show]) item.dispose();
      mesh.destroy();
      for (const t of [depths, scene]) (t as { destroy?: () => void }).destroy?.();
    },
  };
}
