import { draw, effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createSkyViewLut, skyViewLutUniform } from '../sky-view-lut/sky-view-lut';
import {
  createFroxelVolumetricFog,
  froxelVolumetricFogUniform,
  type FroxelVolumetricFogCamera,
} from '../froxel-volumetric-fog/froxel-volumetric-fog';
import { createRaymarchedCloudLayer } from '../raymarched-cloud-layer/raymarched-cloud-layer';
import { createAnisotropicKuwahara } from '../anisotropic-kuwahara/anisotropic-kuwahara';
import { createPyramidBloom } from '../pyramid-bloom/pyramid-bloom';
import { createScalableAmbientObscurance } from '../scalable-ambient-obscurance/scalable-ambient-obscurance';
import depthShader from './passes/depth.wgsl';
import backdrop from './passes/plate.wgsl';
import fieldShader from './passes/field.wgsl';
import shelter from './passes/shelter.wgsl';
import shadow from './passes/shadow.wgsl';
import finish from './passes/finish.wgsl';

export function camera(aspect: number, x = 0, y = 0): FroxelVolumetricFogCamera {
  // Orbit the point four metres into the original view. Narrow screens need less lateral travel.
  const yaw = Math.max(-1, Math.min(1, x)) * 0.05 * Math.min(1, aspect);
  const pitch = Math.max(-1, Math.min(1, y)) * 0.022;
  const dx = Math.sin(yaw) * Math.cos(pitch),
    dy = Math.sin(pitch),
    dz = Math.cos(yaw) * Math.cos(pitch);
  return {
    position: [4 * dx, 4 * dy, 4 * (dz - 1)],
    forward: [-dx, -dy, -dz],
    up: [0, 1, 0],
    verticalFov: 2 * Math.atan(0.45),
    aspect,
  };
}
export const phases = { Night: 0, Sunrise: 1, Day: 2 } as const;
export type Lighting = keyof typeof phases;

// Rotate the lunar shadow camera with the moon so the map stays well
// conditioned even as the moon passes directly overhead. The two sources
// exchange at zero direct intensity, with the sun still below the ridge.
export function lightAt(phase: number) {
  const t = Math.max(0, Math.min(2, phase));
  const lunar = t < 0.55;
  const turn = lunar ? 2.25 * (t / 0.55) ** 2 : 0;
  const c = Math.cos(turn),
    s = Math.sin(turn);
  // One signed distance along the line from the horizon to the day sun.
  // Continue below the ridge with the same tangent and nonzero velocity.
  const distance = t - 1;
  const rise = distance * (0.35 + 0.65 * Math.abs(distance));
  const x = lunar ? 0.445 : 0.042 - 0.382 * rise;
  const y = lunar ? 0.418 : 0.028 + 0.792 * rise;
  const light: [number, number, number, number] = [x, y * c + s, y * s - c, t];
  const fade = Math.min(1, Math.abs(t - 0.55) / 0.35);
  const power = fade * fade * (3 - 2 * fade);
  // Orthographic map in rotated coordinates around (0,0,-3).
  const projection = [
    0.2,
    0,
    0,
    0,
    (-x * s) / 5,
    (c - y * s) / 5,
    -s * 0.1,
    0,
    (x * c) / 5,
    (s + y * c) / 5,
    c * 0.1,
    0,
    (3 * x * c) / 5,
    (3 * (s + y * c)) / 5,
    0.5 + 0.3 * c,
    1,
  ];
  return { light, projection, rotation: [c, s], power };
}
const plateSize = ([w, h]: readonly number[]): [number, number] => [Math.ceil(w! / 2), Math.ceil(h! / 2)];
const radius = 0.18;
function aoView([width, height]: readonly [number, number]) {
  // Half-resolution camera, with a guard band for the closest floor at 2 m.
  const focal = height / 1.8;
  const border = Math.ceil((radius * focal) / 1.9);
  const size = [Math.ceil(width / 2) + 2 * border, Math.ceil(height / 2) + 2 * border] as const;
  return { size, focal };
}
export async function createEveningGust(gpu: Gpu, output: Target | Surface) {
  const size = output.size;
  const small = plateSize(size);
  const { projection } = lightAt(0);
  const sky = await createSkyViewLut(gpu, {
    sunDirection: [0.445, 0.418, -1],
    altitude: 2,
  });
  const clouds = await createRaymarchedCloudLayer(gpu, {
    sky,
    size: small,
    coverage: 0.65,
    type: 0.94,
    seed: 3,
    renderScale: 1,
  });
  const map = target(gpu, { size: [512, 512], format: 'r8unorm', depth: 'depth32float' });
  const fog = await createFroxelVolumetricFog(gpu, {
    sky,
    camera: camera(size[0] / size[1]),
    medium: { density: 0.078, baseHeight: 1, falloff: 10, anisotropy: 0.49, albedo: [0.98, 0.94, 0.91] },
    shadow: { map, viewProjection: projection, bias: 0.0008 },
    maxDistance: 6,
    size: [128, 80, 48],
  });
  const plate = target(gpu, { size: small, format: 'rgba8unorm' });
  const painted = target(gpu, { size: small, format: 'rgba8unorm' });
  const field = target(gpu, { size, format: 'rgba16float', depth: true });
  const hdr = target(gpu, { size, format: 'rgba16float' });
  const glow = target(gpu, { size, format: 'rgba16float' });
  const depth = target(gpu, { size: aoView(size).size, format: 'r32float' });
  const trace = effect(gpu, depthShader);
  const ao = createScalableAmbientObscurance(gpu, { ...aoView(size), radius, strength: 0.28, edge: 0.054 });
  const cast = effect(gpu, shadow);
  const horizon = effect(gpu, backdrop, {
    set: { sky: skyViewLutUniform(sky), skyView: sky.skyView, samp: sky.sampler },
  });
  const brush = createAnisotropicKuwahara(gpu, { radius: 3, sectors: 4 });
  const vegetation = (instances: number) =>
    draw(gpu, { shader: fieldShader, vertices: 18, instances, depth: { compare: 'less', write: true } });
  const cards = vegetation(9700),
    blades = vegetation(44000);
  const composite = effect(gpu, shelter, {
    set: {
      samp: sky.sampler,
      integrated: fog.integrated,
      fogSampler: fog.sampler,
      shadowMap: map,
      compareSun: fog.shadowSampler,
      projection,
    },
  });
  const bloom = createPyramidBloom(gpu, { size, intensity: 0.48, radius: 1.65 });
  const grade = effect(gpu, finish);
  return {
    encode(
      f: Frame,
      out: Target | Surface,
      time: number,
      stepped = true,
      [orbitX, orbitY]: readonly [number, number] = [0, 0],
      occlusion = true,
      lighting: Lighting | number = 'Night',
    ) {
      const [w, h] = out.size;
      const aspect = w / h;
      if (hdr.size[0] !== w || hdr.size[1] !== h) {
        const next = plateSize(out.size);
        for (const t of [field, hdr, glow]) t.resize(out.size);
        for (const t of [plate, painted]) t.resize(next);
        const view = aoView(out.size);
        depth.resize(view.size);
        ao.resize(view.size);
        ao.set({ focal: view.focal });
        brush.resize(next);
        clouds.resize(next);
        bloom.resize(out.size);
      }
      const span = Math.min(1.91, 1.04 * aspect);
      const {
        light,
        projection: matrix,
        rotation,
        power,
      } = lightAt(typeof lighting === 'number' ? lighting : phases[lighting]);
      const day = Math.max(0, light[3] - 1);
      sky.set({ sunDirection: [light[0], light[1], light[2]] });
      cast.set({ span, time, light, rotation });
      fog.set({
        camera: camera(aspect, orbitX, orbitY),
        medium: { sun: power * (1 + 3 * day) },
        shadow: { map, viewProjection: matrix, bias: 0.0008 },
      });
      const grid = froxelVolumetricFogUniform(fog);
      const [x, y, z] = grid.position;
      const scale = (v: readonly number[], k: number): [number, number, number] => [
        v[0]! * k,
        v[1]! * k,
        v[2]! * k,
      ];
      f.pass(map, cast);
      sky.encode(f);
      fog.encode(f);
      clouds.encode(f, {
        time: time * 2,
        camera: {
          position: [x, y + 2, z],
          rayForward: [...grid.forward],
          rayRight: scale(grid.right, aspect * grid.tanHalfFov),
          rayUp: scale(grid.up, grid.tanHalfFov),
        },
      });
      horizon.set({
        grid,
        light,
        sky: skyViewLutUniform(sky),
        view: [...plate.size, aspect, time],
        clouds: clouds.view,
      });
      f.pass(plate, horizon);
      brush.encode(f, plate, painted);
      const grassTime = time * 0.5;
      cards.set({ grid, light, view: [aspect, grassTime, 0, 1] });
      blades.set({ grid, light, view: [aspect, grassTime, 0, 0] });
      f.pass({ target: field, clear: [0, 0, 0, 0] }, (p) => {
        p.draw(cards);
        p.draw(blades);
      });
      if (occlusion) {
        trace.set({ grid, camera: [...depth.size, h / 1.8, 0], span, time });
        f.pass(depth, trace);
        ao.encode(f, depth.color);
      }
      composite.set({
        source: light,
        power,
        projection: matrix,
        visibility: ao.visibility,
        aoEnabled: occlusion ? 1 : 0,
        view: [w, h, time, stepped ? 1 : 0],
        span,
        grid,
        plate: painted,
        field,
      });
      f.pass(hdr, composite);
      bloom.encode(f, hdr, glow);
      grade.set({
        exposure: 1 - 0.13 * light[3] - 0.02 * day,
        picture: glow,
        original: hdr,
      });
      f.pass(out, grade);
    },
    dispose() {
      for (const item of [
        grade,
        bloom,
        composite,
        ao,
        trace,
        blades,
        cards,
        brush,
        horizon,
        cast,
        fog,
        clouds,
        sky,
      ])
        item.dispose();
      for (const t of [map, plate, painted, field, hdr, glow, depth])
        (t as Target & { destroy?: () => void }).destroy?.();
    },
  };
}
