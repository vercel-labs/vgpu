import { draw, effect, target, type Frame, type Gpu, type Target, type Surface } from 'vgpu';
import { createBezierBladeGrass } from '../../bezier-blade-grass/bezier-blade-grass';
import { createSkyViewLut, skyViewLutUniform } from '../../sky-view-lut/sky-view-lut';
import background from './passes/sky.wgsl';
import blades from './passes/grass.wgsl';
import finish from './passes/finish.wgsl';

export const initialView = { height: 1.03, yaw: 0, pitch: -0.125, wind: 1.18, exposure: 1.41 };
const sun = [0.196, 0.106, -Math.sqrt(1 - 0.196 ** 2 - 0.106 ** 2)] as const;
const size = 20;
function ground() {
  return Float32Array.from({ length: 129 * 129 }, (_, i) => {
    const x = ((i % 129) / 128 - 0.5) * size,
      z = (Math.floor(i / 129) / 128 - 0.5) * size;
    return (
      0.31 * Math.sin(0.49 * x + 0.27 * z) + 0.18 * Math.sin(0.7 * z - 0.22 * x) + 0.032 * Math.sin(x * 2.8 + z * 1.7)
    );
  });
}
export function meadowCamera(aspect: number, time: number, settings: typeof initialView) {
  const { pitch, height } = settings;
  // Shift the portrait framing towards the sun and keep it in shot through the drift.
  const portrait = Math.max(0, Math.min(1, (1 - aspect) * 2));
  const yaw = settings.yaw + portrait * 0.15 + 0.052 * Math.sin(time * 0.24);
  const eye: [number, number, number] = [0.4 * Math.sin(time * 0.17), height, 7.8 + 0.38 * Math.cos(0.2 * time)];
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch),
    cy = Math.cos(yaw),
    sy = Math.sin(yaw);
  const forward = [sy * cp, sp, -cy * cp],
    right = [cy, 0, sy],
    up = [-sp * sy, cp, sp * cy];
  const focal = 2.58;
  const row = (v: number[], k: number) => [...v.map((x) => x * k), -k * v.reduce((s, x, i) => s + x * eye[i]!, 0)];
  const rows = [row(right, focal / aspect), row(up, focal), row(forward, 1), row(forward, 1)];
  rows[2]![3]! -= 0.035;
  const viewProjection = Float32Array.from({ length: 16 }, (_, i) => rows[i % 4]![i >> 2]!);
  return {
    camera: { eye, viewProjection },
    view: {
      vp: viewProjection,
      eye,
      forward,
      right: right.map((x) => (x * aspect) / focal),
      up: up.map((x) => x / focal),
      sun,
      time,
      exposure: settings.exposure,
    },
  };
}
export async function createWindMeadow(gpu: Gpu, output: Target | Surface, count = 420000) {
  const sky = await createSkyViewLut(gpu, { sunDirection: sun, altitude: 2, sunAngularRadius: 0.014 });
  const field = await createBezierBladeGrass(gpu, {
    maxBlades: count,
    surface: ground(),
    size,
    height: 0.52,
    range: 34,
    lod: 5,
  });
  const hdr = target(gpu, { size: output.size, format: 'rgba16float', depth: true });
  const horizon = draw(gpu, {
    shader: background,
    vertices: 3,
    depth: false,
    set: {
      sky: skyViewLutUniform(sky),
      skyView: sky.skyView,
      transmittance: sky.transmittance,
      skySampler: sky.sampler,
    },
  });
  const grass = draw(gpu, {
    shader: blades,
    geometry: { topology: 'triangle-strip', vertexCount: 12 },
    depth: { compare: 'less', write: true },
    set: { blades: field.blades, visible: field.visible },
  });
  const grade = effect(gpu, finish, { set: { picture: hdr } });
  return {
    hdr,
    field,
    encode(frame: Frame, time: number, dt: number, settings = initialView) {
      const [w, h] = output.size;
      if (w !== hdr.size[0] || h !== hdr.size[1]) hdr.resize(output.size);
      const { camera, view } = meadowCamera(w / h, time, settings);
      field.set({ camera, wind: settings.wind });
      sky.encode(frame);
      field.simulate(frame, dt);
      horizon.set({ view });
      grass.set({ view });
      grade.set({ exposure: settings.exposure });
      frame.pass({ target: hdr }, (pass) => {
        pass.draw(horizon);
        pass.draw(grass, { indirect: field.args });
        pass.draw(grass, { indirect: { buffer: field.args, offset: 16 } });
      });
      frame.pass(output, grade);
    },
    dispose() {
      grade.dispose();
      grass.dispose();
      horizon.dispose();
      field.dispose();
      sky.dispose();
      (hdr as Target & { destroy?: () => void }).destroy?.();
    },
  };
}
