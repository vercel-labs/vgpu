import {
  compute,
  draw,
  effect,
  storage,
  target,
  type Frame,
  type Gpu,
  type StorageBuffer,
  type Surface,
  type Target,
} from 'vgpu';
import { NO_ORBIT, orbitEye, type PageOrbitOptions, type PageOrbitView } from '../../page-support/orbit';
import { subsurfaceMedium } from '../../random-walk-subsurface/random-walk-subsurface';
import { createBakedSubsurface } from '../baked-subsurface';
import { shapes } from './shapes';
import copyShader from './copy.wgsl';
import groundShader from './ground.wgsl';
import lightShader from './light.wgsl';
import solidShader from './solid.wgsl';

type V = [number, number, number];
const PIVOT: V = [0, 0.42, 0];
const EYE: V = [0, 3.6, 5.2];

const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s];
const unit = (a: V) => scale(a, 1 / Math.hypot(...a));

function clipOf(eye: V, [width, height]: readonly [number, number]) {
  const back = unit(sub(eye, PIVOT));
  const right = unit(cross([0, 1, 0], back));
  const up = cross(back, right);
  const aspect = width / height;
  const f = 3.5 * Math.min(1, aspect / 1.25);
  const [near, far] = [0.1, 100];
  const row = (axis: V, s: number, w = 0) => [...scale(axis, s), -s * dot(axis, eye) + w];
  const [x, y] = [row(right, f / aspect), row(up, f)];
  const [z, w] = [row(back, far / (near - far), (near * far) / (near - far)), row(back, -1)];
  return [0, 1, 2, 3].flatMap((c) => [x[c]!, y[c]!, z[c]!, w[c]!]);
}

const START = 1.8;
/** A square lamp that circles the shapes and always faces them. */
function lampOf(time: number) {
  const angle = START + 0.45 * time;
  const centre: V = [2.1 * Math.sin(angle), 2.7, 2.1 * Math.cos(angle)];
  const away = unit(sub(centre, PIVOT));
  const side = unit(cross([0, 1, 0], away));
  return { centre, u: scale(side, 0.8), v: scale(cross(away, side), 0.8), colour: [60, 57, 52] };
}

export async function createView(gpu: Gpu, _output?: Target | Surface, { step = 0.05, walks = 1024 } = {}) {
  const { positions, normals, indices } = shapes(step);
  const vertices = positions.length / 3;
  const medium = subsurfaceMedium({ colour: [0.76, 0.78, 0.69], radius: [0.085, 0.05, 0.034] });
  const baked = await createBakedSubsurface(gpu, { positions, indices, medium, walks });
  const owned: StorageBuffer[] = [];
  const upload = (data: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>) => {
    const b = storage(gpu, data.byteLength, 'read');
    owned.push(b);
    b.write(data);
    return b;
  };
  const packed = new Float32Array(8 * vertices);
  for (let v = 0; v < vertices; v++) {
    packed.set(positions.subarray(3 * v, 3 * v + 3), 8 * v);
    packed.set(normals.subarray(3 * v, 3 * v + 3), 8 * v + 4);
  }
  const mesh = upload(packed);
  const corners = upload(Uint32Array.from(indices));
  const light = compute(gpu, lightShader, { set: { ...baked.tree, mesh, irradiance: baked.irradiance } });
  const solid = draw(gpu, {
    shader: solidShader,
    vertices: indices.length,
    cull: 'back',
    set: { mesh, corners, scattered: baked.scattered },
  });
  const ground = draw(gpu, { shader: groundShader, vertices: 6, set: { ...baked.tree } });
  const copy = effect(gpu, copyShader);
  await light.compile();
  let picture: Target | undefined;
  return {
    baked,
    orbit: { pitch: [-0.45, 0.8], zoom: [0.55, 1.7] } satisfies PageOrbitOptions,
    encode(frame: Frame, output: Target | Surface, time = 0, _delta = 0, orbit: PageOrbitView = NO_ORBIT) {
      const size: [number, number] = [output.size[0], output.size[1]];
      if (!picture) picture = target(gpu, { size, format: 'rgba8unorm', depth: true, msaa: 4 });
      else if (picture.size[0] !== size[0] || picture.size[1] !== size[1]) picture.resize(size);
      const lamp = lampOf(time);
      const camera = { clip: clipOf(orbitEye(EYE, PIVOT, orbit) as V, size), encode: 1 };
      baked.encodeBake(frame, 4);
      light.set({ lamp });
      frame.computePass({ label: 'light' }, (p) => p.dispatch(light, Math.ceil(vertices / 64)));
      baked.encode(frame);
      ground.set({ camera, lamp });
      solid.set({ camera });
      frame.pass({ target: picture, clear: [0, 0, 0, 1] }, (p) => {
        p.draw(solid);
        p.draw(ground);
      });
      copy.set({ picture, decode: { on: output.format.endsWith('-srgb') ? 1 : 0 } });
      frame.pass(output, copy);
    },
    dispose() {
      for (const k of [light, solid, ground, copy]) k.dispose();
      baked.dispose();
      for (const b of owned) (b as StorageBuffer & { destroy?: () => void }).destroy?.();
    },
  };
}
