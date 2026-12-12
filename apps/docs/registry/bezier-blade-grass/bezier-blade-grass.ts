import { compute, draw, storage, type Gpu, type Frame, type FramePass, type StorageBuffer } from 'vgpu';
import placement from './passes/place.wgsl';
import simulation from './passes/simulate.wgsl';
import strips from './passes/draw.wgsl';

export interface BezierBladeCamera {
  viewProjection: Float32Array;
  eye: readonly [number, number, number];
}
interface WindOptions {
  wind?: number;
  windDirection?: readonly [number, number];
  stiffness?: number;
}
export interface BezierBladeGrassOptions extends WindOptions {
  maxBlades: number;
  surface: Float32Array;
  size?: number;
  height?: number;
  tolerance?: number;
  range?: number;
  lod?: number;
}
export interface BezierBladeGrass {
  readonly blades: StorageBuffer;
  readonly visible: StorageBuffer;
  readonly args: StorageBuffer;
  set(values: WindOptions & { camera?: BezierBladeCamera }): void;
  simulate(frame: Frame, dt: number): void;
  draw(pass: FramePass, camera: BezierBladeCamera): void;
  reset(): void;
  dispose(): void;
}
function requireField(ok: boolean, name: string) {
  if (!ok) throw new RangeError(`bezier-blade-grass: invalid ${name}`);
}
function checkCamera(c: BezierBladeCamera) {
  requireField(c?.eye?.length === 3 && c.eye.every(Number.isFinite), 'camera.eye');
  requireField(
    c.viewProjection instanceof Float32Array &&
      c.viewProjection.length === 16 &&
      c.viewProjection.every(Number.isFinite),
    'camera.viewProjection',
  );
}
function windSettings({ wind = 1, windDirection = [1, 0], stiffness = 4 }: WindOptions) {
  requireField(Number.isFinite(wind) && wind >= 0, 'wind');
  requireField(Number.isFinite(stiffness) && stiffness >= 0, 'stiffness');
  requireField(windDirection?.length === 2 && windDirection.every(Number.isFinite), 'windDirection');
  const length = Math.hypot(...windDirection);
  requireField(length > 0 && Number.isFinite(length), 'windDirection');
  const direction: [number, number] = [windDirection[0] / length, windDirection[1] / length];
  return { wind, direction, stiffness };
}
// firstVertex selects the far strip; firstInstance remains zero on both draws.
const counters = new Uint32Array([12, 0, 0, 0, 6, 0, 12, 0]);
export async function createBezierBladeGrass(gpu: Gpu, options: BezierBladeGrassOptions): Promise<BezierBladeGrass> {
  const { maxBlades: n, surface, size = 20, height = 0.45, range = 22, lod = 6 } = options;
  let settings = windSettings(options);
  const { tolerance = 0.05 } = options;
  requireField(Number.isInteger(n) && n >= 1 && n <= 1e6, 'maxBlades');
  requireField(
    surface instanceof Float32Array &&
      surface.length >= 4 &&
      Number.isInteger(Math.sqrt(surface.length)) &&
      surface.every(Number.isFinite),
    'surface',
  );
  for (const [key, value] of Object.entries({ size, height, range, lod }))
    requireField(Number.isFinite(value) && value > 0, key);
  requireField(Number.isFinite(tolerance) && tolerance >= 0, 'tolerance');
  const cleanups: Array<() => void> = [];
  function allocate(bytes: number, indirect = false) {
    const buffer = storage(gpu, bytes, { indirect });
    cleanups.push(() => (buffer as StorageBuffer & { destroy?: () => void }).destroy?.());
    return buffer;
  }
  const dispose = () => {
    while (cleanups.length) cleanups.pop()!();
  };
  try {
    const ground = allocate(surface.byteLength);
    ground.write(new Float32Array(surface));
    const blades = allocate(n * 48),
      visible = allocate(n * 8),
      args = allocate(32, true);
    const place = compute(gpu, placement, {
      set: { ground, blades, field: { size, height, side: Math.sqrt(surface.length) } },
    });
    cleanups.push(() => place.dispose());
    const update = compute(gpu, simulation, { set: { blades, visible, args } });
    cleanups.push(() => update.dispose());
    const render = draw(gpu, {
      shader: strips,
      geometry: { topology: 'triangle-strip', vertexCount: 12 },
      depth: { compare: 'less', write: true },
      set: { blades, visible },
    });
    cleanups.push(() => render.dispose());
    await Promise.all([place.compile(), update.compile()]);
    let camera: BezierBladeCamera | undefined;
    let time = 0,
      dirty = true;
    const groups = Math.ceil(n / 128);
    return {
      blades,
      visible,
      args,
      dispose,
      reset() {
        dirty = true;
        time = 0;
      },
      set(values) {
        const { wind = settings.wind, windDirection = settings.direction, stiffness = settings.stiffness } = values;
        const next = windSettings({ wind, windDirection, stiffness });
        if (values.camera !== undefined) {
          checkCamera(values.camera);
          camera = { eye: [...values.camera.eye], viewProjection: values.camera.viewProjection.slice() };
        }
        settings = next;
      },
      simulate(frame, dt) {
        requireField(Number.isFinite(dt) && dt >= 0 && dt <= 0.1, 'dt');
        if (!camera) throw new Error('set camera before simulate');
        const steps = Math.max(1, Math.ceil(dt * 30));
        update.set({
          stepData: {
            vp: camera.viewProjection,
            eye: camera.eye,
            time,
            dt: dt / steps,
            steps,
            ...settings,
            range,
            lod,
            tolerance,
          },
        });
        args.write(counters);
        frame.computePass((pass) => {
          if (dirty) pass.dispatch(place, groups);
          pass.dispatch(update, groups);
        });
        dirty = false;
        time += dt;
      },
      draw(pass, c) {
        checkCamera(c);
        if (dirty) throw new Error('simulate before draw');
        render.set({ vp: c.viewProjection });
        pass.draw(render, { indirect: args });
        pass.draw(render, { indirect: { buffer: args, offset: 16 } });
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
