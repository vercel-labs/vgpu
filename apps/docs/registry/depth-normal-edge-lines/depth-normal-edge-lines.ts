import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import shader from './passes/ink.wgsl';

type Triple = readonly [number, number, number];
function response(signal: number, t: number) {
  if (!Number.isFinite(t) || t <= 0) throw new RangeError('threshold');
  return Math.max(0, Math.min(1, signal / t - 1));
}
export function edgeLinesDepthCpu(z: Triple, t: number) {
  if (!z.every(v => Number.isFinite(v) && v > 0)) throw new RangeError('depth');
  return response(((z[2]-z[1]) - (z[1]-z[0])) / z[1], t);
}
export function edgeLinesNormalCpu(a: Triple, b: Triple, t: number) {
  for (const n of [a,b]) if (!(Math.abs(Math.hypot(...n)-1) < .001)) throw new RangeError('normal');
  return response(.5 * a.reduce((sum,v,i) => sum + (v-b[i]!)**2,0), t);
}
export function edgeLinesCombineCpu(rgb: Triple, coverage: number) {
  if (!rgb.every(Number.isFinite)) throw new RangeError('rgb');
  if (!(coverage >= 0 && coverage <= 1)) throw new RangeError('coverage');
  return rgb.map(v => v * (1-coverage) + .12*v*coverage);
}

type Options = { width?: number };
function checked(width: number) {
  if (!(width >= 0 && width <= 3)) throw new RangeError('width');
  return width;
}
export function createDepthNormalEdgeLines(gpu: Gpu, {width = 2}: Options = {}) {
  let pixels = checked(width);
  const pass = effect(gpu, shader);
  return {
    set(next: Options) { if (next.width !== undefined) pixels = checked(next.width); },
    encode(frame: Frame, colour: Target, geometry: Target, output: Target | Surface) {
      if (colour === geometry || output === colour || output === geometry) throw new RangeError('output alias');
      for (const input of [colour,geometry]) {
        if (input.size.some((s,i) => s !== output.size[i])) throw new RangeError('size');
      }
      pass.set({ colour, geometry, ink: { width: pixels } });
      frame.pass(output,pass);
    },
    dispose() { pass.dispose(); },
  };
}
