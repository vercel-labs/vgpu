import { compute, effect, sampler, target, texture, type Frame, type Gpu, type Target } from 'vgpu';
import { skyViewLutUniform, type SkyViewLut } from '../sky-view-lut/sky-view-lut';
import type { RaymarchedCloudLayerCamera } from '../raymarched-cloud-layer/raymarched-cloud-layer';
import shape from '../raymarched-cloud-layer/passes/shape-noise.wgsl';
import detail from '../raymarched-cloud-layer/passes/detail-noise.wgsl';
import weather from '../raymarched-cloud-layer/passes/weather-map.wgsl';
import curl from '../raymarched-cloud-layer/passes/curl-noise.wgsl';
import march from './passes/march.wgsl';
import smooth from './passes/smooth.wgsl';

type Size = readonly [number, number];
export interface AdaptiveCloudLayerOptions {
  sky: SkyViewLut;
  size: Size;
  renderScale?: 2 | 4;
  coverage?: number;
  /** Altitudes in km, above sea level. */
  bottom?: number;
  top?: number;
  density?: number;
  /** Signed km/s. */
  windSpeed?: number;
  seed?: number;
}
export interface AdaptiveCloudLayer {
  readonly view: Target;
  readonly reflection: Target;
  readonly sampler: GPUSampler;
  readonly reflectionSampler: GPUSampler;
  encode(frame: Frame, values: { time: number; camera: RaymarchedCloudLayerCamera }): void;
  set(values: Omit<AdaptiveCloudLayerOptions, 'sky' | 'size' | 'renderScale'>): void;
  resize(size: Size, renderScale?: 2 | 4): void;
  dispose(): void;
}

const defaults = { coverage: 0.6, bottom: 1.6, top: 4.2, density: 1, windSpeed: 0.03, seed: 0 };

function resolveWeather(current: typeof defaults, values: Parameters<AdaptiveCloudLayer['set']>[0]) {
  const next = { ...current };
  for (const name of Object.keys(defaults) as (keyof typeof defaults)[]) {
    const value = values[name];
    if (value === undefined) continue;
    if (!Number.isFinite(value)) throw RangeError(`Invalid ${name}`);
    next[name] = value;
  }
  if (next.coverage < 0 || next.coverage > 1) throw RangeError('coverage must be in [0,1]');
  if (next.bottom < 0.01 || next.top > 50 || next.top - next.bottom < 0.01) throw RangeError('Invalid bottom/top in km');
  if (next.density < 0 || next.density > 4) throw RangeError('density must be in [0,4]');
  if (Math.abs(next.windSpeed) > 1) throw RangeError('windSpeed must be in [-1,1]');
  if (!Number.isInteger(next.seed) || Math.abs(next.seed) > 65535) throw RangeError('Invalid seed');
  return next;
}

// A 192-column chart spans 1.875° per column. Keep the angular error
// much smaller than that while the primary view tracks the exact light.
function chartLight(sky: ReturnType<typeof skyViewLutUniform>) {
  const [x,y,z] = sky.sunDirection;
  const bins = 720 / Math.PI;
  return { ...sky,
    sunDirection: [Math.round(Math.atan2(z,x)*bins), Math.round(Math.asin(Math.max(-1,Math.min(1,y)))*bins)],
    sunIlluminance: sky.sunIlluminance.map(n => Math.round(n*100)),
  };
}

export async function createAdaptiveCloudLayer(gpu: Gpu, options: AdaptiveCloudLayerOptions): Promise<AdaptiveCloudLayer> {
  const { sky } = options;
  skyViewLutUniform(sky);
  let state = resolveWeather(defaults, options);
  let divisor = options.renderScale ?? 4;
  function dimensions(size: Size, scale: number): Size {
    if (scale !== 2 && scale !== 4) throw RangeError('renderScale must be 2 or 4');
    if (size.length !== 2 || !size.every(n => Number.isInteger(n) && n >= 1 && n <= gpu.device.limits.maxTextureDimension2D)) throw RangeError('Invalid size');
    return [Math.ceil(size[0]/scale), Math.ceil(size[1]/scale)];
  }
  const size = dimensions(options.size, divisor);
  const cleanup: (() => void)[] = [];
  let disposed = false;
  function live() { if (disposed) throw Error('adaptive-cloud-layer disposed'); }
  function dispose() {
    disposed = true;
    while (cleanup.length) cleanup.pop()!();
  }
  function image(size: Size) { return target(gpu, { format: 'rgba16float', size }); }
  function release(t: Target) { (t as Target & { destroy(): void }).destroy(); }
  const linear = { minFilter: 'linear', magFilter: 'linear' } as const;
  const tiled = sampler(gpu, { ...linear, addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
  const reflectionSampler = sampler(gpu, { ...linear, addressModeU: 'repeat', addressModeV: 'clamp-to-edge' });
  const viewSampler = sampler(gpu, { ...linear, addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
  try {
    let view = image(size);
    cleanup.push(() => release(view));
    const samples = image(size);
    cleanup.push(() => release(samples));
    const reflection = image([192, 48]);
    cleanup.push(() => release(reflection));
    function bake(key: string, shader: typeof shape, side: number, volume: boolean) {
      const spec = { format: 'rgba8unorm', usage: ['texture_binding', 'storage_binding'] } as const;
      const noise = volume
        ? texture(gpu, { ...spec, usage: [...spec.usage], kind: '3d', size: [side,side,side] })
        : texture(gpu, { ...spec, usage: [...spec.usage], kind: '2d', size: [side,side] });
      cleanup.push(() => noise.destroy());
      const kernel = compute(gpu, shader, { set: { [key]: noise } });
      cleanup.push(() => kernel.dispose());
      const groups = side / (volume ? 4 : 8);
      return { noise, kernel, key, groups, layers: volume ? groups : 1 };
    }
    const fields = [bake('shapeNoise',shape,128,true), bake('detailNoise',detail,32,true),
      bake('weatherMap',weather,1024,false), bake('curlNoise',curl,128,false)];
    function pass() {
      const draw = effect(gpu, march, { set: {
        ...Object.fromEntries(fields.map(f => [f.key, f.noise])), tiled, skySampler: sky.sampler,
        transmittance: sky.transmittance, skyView: sky.skyView,
      } });
      cleanup.push(() => draw.dispose());
      return draw;
    }
    const screen = pass(), chart = pass();
    const filter = effect(gpu, smooth, { set: { samples, linear: viewSampler } });
    cleanup.push(() => filter.dispose());
    await Promise.all([...fields.map(f => f.kernel.compile()), screen.compile(samples), filter.compile(view), chart.compile(reflection)]);
    let chartKey: string | undefined;
    let baked = false;
    const encoded = new WeakSet<Frame>();
    return {
      get view() { live(); return view; }, reflection, reflectionSampler, sampler: viewSampler, dispose,
      set(values) { live(); state = resolveWeather(state, values); },
      resize(output, scale = divisor) {
        live();
        const next = dimensions(output, scale);
        if (next.some((n,i) => n !== view.size[i])) {
          const previous = view;
          const replacement = image(next);
          try { samples.resize(next); } catch (error) { release(replacement); throw error; }
          view = replacement;
          release(previous);
        }
        divisor = scale;
      },
      encode(frame, { time, camera }) {
        live();
        if (encoded.has(frame)) throw Error('encode twice in one frame');
        if (!Number.isFinite(time) || !Number.isFinite(Math.fround(time))) throw RangeError('Invalid time');
        for (const key of ['position','rayForward','rayRight','rayUp'] as const) {
          const v = camera[key];
          if (v.length !== 3 || !v.every(n => Number.isFinite(n) && Number.isFinite(Math.fround(n))) || (key !== 'position' && !Math.hypot(...v))) throw RangeError(`Invalid camera.${key}`);
        }
        const { rayForward: forward, rayRight: right, rayUp: up, position: [x,y,z] } = camera;
        const determinant = forward[0] * (right[1]*up[2] - right[2]*up[1])
          + forward[1] * (right[2]*up[0] - right[0]*up[2])
          + forward[2] * (right[0]*up[1] - right[1]*up[0]);
        if (Math.abs(determinant) < 1e-8) throw RangeError('Degenerate camera.rayForward/rayRight/rayUp');
        const params = skyViewLutUniform(sky);
        const eye = [0, params.groundRadius + Math.max(1,y)/1000, 0];
        const { bottom, top, coverage, density, windSpeed, seed } = state;
        const layer = { bottom, top, coverage, density, shapeScale: 7, detailScale: 1.1,
          weatherScale: 80, wind: windSpeed*time, detailStrength: 1, groundRadius: params.groundRadius,
          curlStrength: 0.25, detailLodDistance: 8, typeBias: 0, seed, offsetX: x/1000, offsetZ: z/1000 };
        encoded.add(frame);
        if (!baked) {
          for (const f of fields) frame.computePass({ label: f.key }, p => p.dispatch(f.kernel, f.groups, f.groups, f.layers));
          baked = true;
        }
        const ray = { eye, forward, right, up };
        screen.set({ sky: params, layer, view: { ...ray, chart: 0, size: view.size } });
        frame.pass({ target: samples }, screen);
        frame.pass({ target: view }, filter);

        // The chart is indexed in world directions. It never depends on the camera basis.
        // Quantize wind time, not camera time. Light bins cache the first sky in each
        // bin; the exact current sky and continuous wind always feed the view.
        const wind = Math.round(time * 2) * 0.5 * windSpeed;
        const key = JSON.stringify([chartLight(params), x, eye[1], z, state, wind]);
        if (key !== chartKey) {
          chart.set({ sky: params, layer: { ...layer, wind }, view: { ...ray, chart: 1, size: reflection.size } });
          frame.pass({ target: reflection }, chart);
          chartKey = key;
        }
      },
    };
  } catch (error) { dispose(); throw error; }
}
