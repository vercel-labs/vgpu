import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import shader from './passes/ink.wgsl';

type Triple = readonly [number, number, number];
function response(signal: number, t: number) {
  if (!Number.isFinite(t) || t <= 0) throw new RangeError('threshold');
  return Math.max(0, Math.min(1, signal / t - 1));
}
export function edgeLinesDepthCpu(z: Triple, t: number) {
  if (!z.every(v => Number.isFinite(v) && v > 0)) throw new RangeError('depth');
  return response(((1/z[1]-1/z[0]) + (1/z[1]-1/z[2])) * z[1], t);
}
export function edgeLinesNormalCpu(a: Triple, b: Triple, t: number) {
  for (const n of [a,b]) if (!(Math.abs(Math.hypot(...n)-1) < .001)) throw new RangeError('normal');
  return response(.5 * a.reduce((sum,v,i) => sum + (v-b[i]!)**2,0), t);
}
export function edgeLinesCombineCpu(rgb: Triple, coverage: number, ink = .88) {
  if (!rgb.every(Number.isFinite)) throw new RangeError('rgb');
  if (!(coverage >= 0 && coverage <= 1)) throw new RangeError('coverage');
  if (!(ink >= 0 && ink <= 1)) throw new RangeError('ink');
  return rgb.map(v => v * (1-coverage) + (1-ink)*v*coverage);
}

const defaults = {width: 2, depth: .04, crease: .22, creaseWidth: .25, taperZ: 8, ink: .88};
export type EdgeLinesOptions = Partial<typeof defaults>;

export function edgeLinesUniform(options: EdgeLinesOptions = {}) {
  const result = {...defaults};
  for (const key of Object.keys(defaults) as (keyof typeof defaults)[]) {
    const value = options[key];
    if (value === undefined) continue;
    const positive = key === 'depth' || key === 'crease' || key === 'taperZ';
    const max = key === 'width' ? 3 : positive ? 3.4e38 : 1;
    if (!Number.isFinite(value) || value < 0 || value > max || (positive && value < 1.18e-38)) {
      throw new RangeError(key);
    }
    result[key] = value;
  }
  return result;
}

export function createDepthNormalEdgeLines(gpu: Gpu, options: EdgeLinesOptions = {}) {
  let ink = edgeLinesUniform(options);
  const pass = effect(gpu, shader);
  return {
    set(next: EdgeLinesOptions) { ink = edgeLinesUniform({...ink, ...next}); },
    encode(frame: Frame, colour: Target, geometry: Target, output: Target | Surface) {
      if (colour === geometry || output === colour || output === geometry) throw new RangeError('output alias');
      for (const input of [colour,geometry]) {
        if (input.size.some((s,i) => s !== output.size[i])) throw new RangeError('size');
      }
      pass.set({ colour, geometry, ink });
      frame.pass(output,pass);
    },
    dispose() { pass.dispose(); },
  };
}
