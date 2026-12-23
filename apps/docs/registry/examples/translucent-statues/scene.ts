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
import { createBakedSubsurface } from '../../baked-subsurface/baked-subsurface';
import type { PreparedSubsurface } from '../../baked-subsurface/prepare';
import { createLtcTables } from '../../ltc-area-lights/ltc-area-lights';
import { subsurfaceMedium } from '../../random-walk-subsurface/random-walk-subsurface';
import traceShader from './passes/trace.wgsl';
import lightShader from './passes/light.wgsl';
import solidShader from './passes/solid.wgsl';
import groundShader from './passes/ground.wgsl';
import filmShader from './passes/film.wgsl';

export type V = [number, number, number];

export interface Model {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  /** A coarse, even copy to bake on, for models with fine detail. */
  proxy?: { positions: Float32Array; indices: Uint32Array };
  /** The same two meshes made ready for the bake, by a worker. */
  prepared?: PreparedSubsurface;
  /** One centimetre in the units of `positions`. */
  centimetre: number;
}
export interface Lamp {
  /** Around the model, in radians: 0 is towards +z. */
  angle: number;
  height: number;
  distance: number;
  /** Side of the square panel. */
  size: number;
  /** Brightness; a larger panel spreads the same light. */
  power: number;
  colour: V;
}
export interface Material {
  /** The colour a thick block of it shows, linear. */
  color: V;
  /** 1 is all subsurface scattering, 0 a plain matte surface of `baseColor`. */
  weight: number;
  baseColor: V;
  /** How far each colour channel travels between bounces, as a share of `scale`. */
  radius: V;
  /** Centimetres. */
  scale: number;
  /** -0.95 to 0.95: bounces send light back below 0, evenly at 0, onwards above 0. */
  anisotropy: number;
  /** Reflectance of the coat seen head-on: 0 for none, 0.04 for wax or polished stone. */
  shine: number;
  roughness: number;
}
export interface Studio {
  yaw: number;
  pitch: number;
  distance: number;
  look: V;
  /** Vertical field of view in radians. */
  fov: number;
  exposure: number;
  floor: V;
  /** Light from every direction, and what is behind the floor. */
  ambient: V;
  lamps: [Lamp, Lamp, Lamp];
  material: Material;
}

const LAMPS = 3;

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function eyeOf({ yaw, pitch, distance, look }: Studio): V {
  return [
    look[0] + distance * Math.cos(pitch) * Math.sin(yaw),
    look[1] + distance * Math.sin(pitch),
    look[2] + distance * Math.cos(pitch) * Math.cos(yaw),
  ];
}
function clipOf(eye: V, look: V, fov: number, aspect: number) {
  const back = unit(sub(eye, look));
  const right = unit(cross([0, 1, 0], back));
  const up = cross(back, right);
  const f = 1 / Math.tan(fov / 2);
  const [near, far] = [0.1, 100];
  const row = (axis: V, s: number) => [...axis.map((x) => x * s), -dot(axis, eye) * s];
  const x = row(right, f / aspect);
  const y = row(up, f);
  const w = row(back, -1);
  const z = row(back, far / (near - far)).map((v, i) => (i === 3 ? v + (near * far) / (near - far) : v));
  return [0, 1, 2, 3].flatMap((c) => [x[c]!, y[c]!, z[c]!, w[c]!]);
}
/** A square panel that faces the middle of the scene. */
function panelOf({ angle, height, distance, size, power, colour }: Lamp, look: V) {
  const at: V = [distance * Math.sin(angle), height, distance * Math.cos(angle)];
  const away = unit(sub(at, look));
  const side = unit(cross(Math.abs(away[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0], away));
  const u = side.map((x) => x * size) as V;
  const v = cross(away, side).map((x) => x * size) as V;
  return {
    corner: at.map((x, i) => x - (u[i]! + v[i]!) / 2) as V,
    u,
    v,
    emission: colour.map((c) => (c * power) / (size * size)) as V,
  };
}

export async function createScene(
  gpu: Gpu,
  model: Model,
  initial: Studio,
  { walks = 1024, links = 128, grid = 512 }: { walks?: number; links?: number; grid?: number } = {}
) {
  let state = structuredClone(initial);
  const mediumOf = ({ color, scale, radius, anisotropy }: Material) =>
    subsurfaceMedium({
      colour: color.map((c) => Math.min(0.985, Math.max(0.002, c))) as V,
      // A channel that does not travel at all is the limit of one that travels very little.
      radius: radius.map((r) => Math.max(1e-4, r * scale * model.centimetre)) as V,
      anisotropy,
    });
  let medium = mediumOf(state.material);
  const vertices = model.positions.length / 3;
  const owned: StorageBuffer[] = [];
  const release = (b?: StorageBuffer) => (b as (StorageBuffer & { destroy?: () => void }) | undefined)?.destroy?.();
  const upload = (data: Uint32Array | Float32Array) => {
    const b = storage(gpu, data.byteLength, 'read');
    owned.push(b);
    b.write(data as Float32Array<ArrayBuffer>);
    return b;
  };
  const interleaved = new Float32Array(vertices * 8);
  for (let v = 0; v < vertices; v++) {
    interleaved.set(model.positions.subarray(3 * v, 3 * v + 3), 8 * v);
    interleaved.set(model.normals.subarray(3 * v, 3 * v + 3), 8 * v + 4);
  }
  const mesh = upload(interleaved);
  const corners = upload(model.indices);

  const baked = await createBakedSubsurface(gpu, {
    ...(model.prepared ? { prepared: model.prepared } : { ...(model.proxy ?? model), detail: model.proxy && model }),
    medium,
    walks,
    links,
  });
  // The floor keeps direct light on a square of `grid` cells and bounced light, which is smoother, on a quarter.
  const coarse = grid / 4;
  const seen = grid * grid + coarse * coarse;
  const ground = storage(gpu, 16 * (seen + vertices));
  owned.push(ground);
  const tables = createLtcTables(gpu);
  const lit = { ...baked.tree, mesh, corners, scattered: baked.scattered, irradiance: baked.irradiance, ground };
  const lightVertices = compute(gpu, lightShader, { entry: 'vertices', set: lit });
  const lightFloor = compute(gpu, lightShader, { entry: 'floors', set: lit });
  const lightBounces = compute(gpu, lightShader, { entry: 'bounces', set: lit });
  const solid = draw(gpu, {
    shader: solidShader,
    vertices: model.indices.length,
    cull: 'back',
    set: {
      mesh,
      corners,
      scattered: baked.scattered,
      irradiance: baked.irradiance,
      ground,
      ...baked.tree,
      matrixTable: tables.matrix,
      amplitudeTable: tables.amplitude,
      tableSampler: tables.sampler,
    },
  });
  const floor = draw(gpu, { shader: groundShader, vertices: 6, set: { ground } });
  const trace = compute(gpu, traceShader, { set: { ...baked.tree, mesh, corners } });
  const film = effect(gpu, filmShader);
  await Promise.all([lightVertices, lightFloor, lightBounces, trace].map((k) => k.compile()));

  // Until the first bake is in use, the solid shows as a matte surface of the same colour.
  const surface = () => {
    const { baseColor, weight, color } = state.material;
    return baked.ready ? { base: baseColor, weight } : { base: color, weight: 0 };
  };
  let samples = 0;
  let lightFrame = 0;
  let size: [number, number] = [0, 0];
  let mean: StorageBuffer | undefined;
  let live: Target | undefined;
  let panels = state.lamps.map((lamp) => panelOf(lamp, state.look));
  return {
    baked,
    vertices,
    triangles: model.indices.length / 3,
    get state() {
      return state;
    },
    get samples() {
      return samples;
    },
    /** Frames of light gathered since the last change. */
    get lightFrames() {
      return lightFrame;
    },
    /** Gathers bounced light again, for when a new bake came into use. */
    refresh() {
      lightFrame = Math.min(lightFrame, 12);
    },
    get mean() {
      return mean;
    },
    get live() {
      return live;
    },
    set(next: Studio) {
      const old = state;
      state = structuredClone(next);
      if (!same(state.lamps, old.lamps) || !same(state.floor, old.floor) || !same(state.look, old.look)) {
        panels = state.lamps.map((lamp) => panelOf(lamp, state.look));
        // Keep a short memory of the old light: it hides the grain of a few rays while a lamp moves.
        lightFrame = Math.min(lightFrame, 3);
        samples = 0;
      }
      const { weight, baseColor } = state.material;
      if (!same([state.ambient, weight, baseColor], [old.ambient, old.material.weight, old.material.baseColor])) {
        lightFrame = Math.min(lightFrame, 6);
        samples = 0;
      }
      // Finding the medium for a colour takes milliseconds: only when the material changed.
      const wanted = same(state.material, old.material) ? medium : mediumOf(state.material);
      if (!same(wanted, medium)) {
        medium = wanted;
        baked.set({ medium });
        lightFrame = Math.min(lightFrame, 12);
        samples = 0;
      }
      if (!same([state.material, state.fov], [old.material, old.fov]) || !same(eyeOf(state), eyeOf(old))) samples = 0;
    },
    /** The light arriving at the surfaces: the scene's own lighting, not part of the bake. */
    light(frame: Frame, { rays = 2, floorRays = 12, bounces = 2 } = {}) {
      const studio = {
        lamps: panels,
        count: LAMPS,
        floor: state.floor,
        grid,
        coarse,
        vertices,
        frame: lightFrame,
        ambient: state.ambient,
        ...surface(),
      };
      lightVertices.set({ studio: { ...studio, rays, bounces } });
      lightFloor.set({ studio: { ...studio, rays: floorRays, bounces } });
      lightBounces.set({ studio: { ...studio, rays, bounces: 32 } });
      frame.computePass({ label: 'light' }, (p) => {
        p.dispatch(lightVertices, Math.ceil(vertices / 64));
        p.dispatch(lightFloor, grid / 8, grid / 8);
        p.dispatch(lightBounces, coarse / 8, coarse / 8);
      });
      lightFrame++;
    },
    resize(output: Target | Surface) {
      if (output.size[0] === size[0] && output.size[1] === size[1]) return;
      size = [output.size[0], output.size[1]];
      release(mean);
      mean = storage(gpu, 16 * size[0] * size[1]);
      if (live) live.resize(size);
      else {
        // Compatibility-mode devices cannot multisample this format: edges are rougher there.
        const msaa = !gpu.device.isCompatibilityMode;
        live = target(gpu, { size, format: 'rgba16float', depth: true, msaa });
      }
      samples = 0;
    },
    trace(frame: Frame) {
      const { fov, look, material } = state;
      trace.set({
        mean,
        view: {
          eye: eyeOf(state),
          scale: Math.tan(fov / 2),
          aim: look,
          index: samples,
          ...medium,
          bounces: 8,
          size,
          lamps: panels,
          floor: state.floor,
          shine: material.shine,
          ambient: state.ambient,
          base: material.baseColor,
          weight: material.weight,
          roughness: Math.max(0.05, material.roughness),
        },
      });
      frame.computePass({ label: 'trace' }, (p) => p.dispatch(trace, Math.ceil(size[0] / 8), Math.ceil(size[1] / 8)));
      samples++;
    },
    render(frame: Frame) {
      const eye = eyeOf(state);
      const camera = { clip: clipOf(eye, state.look, state.fov, size[0] / size[1]), eye };
      const { shine, roughness } = state.material;
      const coat = {
        lamps: panels,
        count: LAMPS,
        ambient: state.ambient,
        floor: state.floor,
        ...surface(),
        shine,
        roughness: Math.max(0.05, roughness),
        seen,
        grid,
        coarse,
      };
      solid.set({ camera, coat });
      floor.set({ camera, settings: { albedo: state.floor, grid, coarse } });
      frame.pass({ target: live!, clear: [...state.ambient, 0] }, (p) => {
        p.draw(floor);
        p.draw(solid);
      });
    },
    /** `split`: the share of the width, from the left, that shows the path-traced picture. */
    develop(frame: Frame, output: Target | Surface, split: number) {
      film.set({ mean, live: live!, film: { size, exposure: state.exposure, split: Math.round(split * size[0]) } });
      frame.pass(output, film);
    },
    dispose() {
      for (const k of [lightVertices, lightFloor, lightBounces, solid, floor, trace, film]) k.dispose();
      baked.dispose();
      tables.dispose();
      release(mean);
      for (const b of owned) release(b);
    },
  };
}
