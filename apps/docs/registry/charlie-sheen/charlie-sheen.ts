/**
 * A sheen lobe for cloth and velvet (Estevez, Kulla, "Production Friendly Microfacet Sheen BRDF", the
 * sheen supplemental of Kulla, Conty, SIGGRAPH 2017 course): the CPU twins of `charlie-sheen.wgsl` and the
 * table of Smith Lambda and directional albedo the shader reads. Doubles.
 *
 * The supplemental fits both Lambda and the albedo with formulas whose coefficients state no licence; this
 * item fits nothing. Lambda is the Smith projected-area integral of the Charlie distribution and E the
 * integral of the sheen over the hemisphere, both computed here by the midpoint rule.
 *
 *   D       = (2 + 1 / alpha) sin(theta_h)^(1 / alpha) / (2 pi), alpha kept above 0.01
 *   Lambda  = (1 / mu) integral max(0, w.m) D(m) dm - 1
 *   Vis     = 1 / ((1 + Lambda(nv) + Lambda(nl)) 4 nv nl)
 *   E(mu)   = integral D Vis nl dw_l
 *
 * `createCharlieSheenTable(gpu, { size })` uploads the size x size table, (Lambda, E, 0, 1) at texel
 * (i, j) for mu = (i + 0.5) / size and alpha = (j + 0.5) / size, as an rgba16float texture.
 */
import { sampler, texture, type Gpu, type Texture } from 'vgpu';

export type Vec3 = [number, number, number];

function fail(fn: string, message: string): never {
  throw new RangeError(`${fn}: ${message}`);
}

function finite(fn: string, name: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(fn, `${name} must be a finite number, got ${String(value)}.`);
  return value;
}

function alphaOf(fn: string, value: unknown): number {
  const a = finite(fn, 'alpha', value);
  if (a <= 0 || a > 1) fail(fn, `alpha must be above 0 and at most 1, got ${a}.`);
  return Math.max(a, 0.01);
}

/** D at the cosine nh. */
export function charlieSheenDistributionCpu(nh: number, alpha: number): number {
  const c = finite('charlieSheenDistributionCpu', 'nh', nh);
  const a = alphaOf('charlieSheenDistributionCpu', alpha);
  return ((2 + 1 / a) * Math.pow(Math.max(1 - c * c, 0), 0.5 / a)) / (2 * Math.PI);
}

/** 1 / ((1 + lambdaView + lambdaLight) 4 nv nl). */
export function charlieSheenVisibilityCpu(nv: number, nl: number, lambdaView: number, lambdaLight: number): number {
  const fn = 'charlieSheenVisibilityCpu';
  return 1 / ((1 + finite(fn, 'lambdaView', lambdaView) + finite(fn, 'lambdaLight', lambdaLight)) * 4 * finite(fn, 'nv', nv) * finite(fn, 'nl', nl));
}

/** D Vis. */
export function charlieSheenCpu(nh: number, nv: number, nl: number, alpha: number, lambdaView: number, lambdaLight: number): number {
  return charlieSheenDistributionCpu(nh, alpha) * charlieSheenVisibilityCpu(nv, nl, lambdaView, lambdaLight);
}

/** 1 - max(sheenColor) albedo. */
export function charlieSheenBaseScaleCpu(albedo: number, sheenColor: Vec3): number {
  return 1 - Math.max(...sheenColor) * finite('charlieSheenBaseScaleCpu', 'albedo', albedo);
}

/**
 * Smith Lambda at cosine `mu`: (1 / mu) integral max(0, w.m) D(m) dm - 1, by the midpoint rule over
 * cos(theta_m) and phi (`steps` x 2 `steps` points, phi over [0, pi] doubled by symmetry).
 */
export function charlieSheenLambdaCpu(mu: number, alpha: number, steps = 96): number {
  const fn = 'charlieSheenLambdaCpu';
  const c = finite(fn, 'mu', mu);
  if (c <= 0 || c > 1) fail(fn, `mu must be above 0 and at most 1, got ${c}.`);
  const a = alphaOf(fn, alpha);
  const s = Math.sqrt(1 - c * c);
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    const ct = (i + 0.5) / steps;
    const st = Math.sqrt(1 - ct * ct);
    const d = charlieSheenDistributionCpu(ct, a);
    for (let j = 0; j < 2 * steps; j++) {
      const projected = s * st * Math.cos((Math.PI * (j + 0.5)) / (2 * steps)) + c * ct;
      if (projected > 0) sum += projected * d;
    }
  }
  // dm = d(cos theta) dphi; phi spans [0, pi] in 2 steps points, doubled.
  return (sum * (1 / steps) * (Math.PI / (2 * steps)) * 2) / c - 1;
}

/**
 * The directional albedo E(mu) = integral D Vis nl dw_l, by the midpoint rule over cos(theta_l) and phi
 * with `steps` x 2 `steps` points; `lambda(mu)` gives Lambda (a table or charlieSheenLambdaCpu).
 */
export function charlieSheenAlbedoCpu(mu: number, alpha: number, lambda: (cosTheta: number) => number, steps = 64): number {
  const fn = 'charlieSheenAlbedoCpu';
  const nv = finite(fn, 'mu', mu);
  if (nv <= 0 || nv > 1) fail(fn, `mu must be above 0 and at most 1, got ${nv}.`);
  const a = alphaOf(fn, alpha);
  const v: Vec3 = [Math.sqrt(1 - nv * nv), 0, nv];
  const lambdaView = lambda(nv);
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    const nl = (i + 0.5) / steps;
    const sl = Math.sqrt(1 - nl * nl);
    const lambdaLight = lambda(nl);
    for (let j = 0; j < 2 * steps; j++) {
      const phi = (Math.PI * (j + 0.5)) / (2 * steps);
      const l: Vec3 = [sl * Math.cos(phi), sl * Math.sin(phi), nl];
      const h: Vec3 = [v[0] + l[0], v[1] + l[1], v[2] + l[2]];
      const nh = h[2] / Math.hypot(...h);
      sum += charlieSheenCpu(nh, nv, nl, a, lambdaView, lambdaLight) * nl;
    }
  }
  return (sum * (1 / steps) * (Math.PI / (2 * steps)) * 2);
}

/**
 * The table: size x size texels of (Lambda, E, 0, 1), row j for alpha = (j + 0.5) / size, column i for
 * mu = (i + 0.5) / size. E uses Lambda interpolated from the row being built.
 */
export function charlieSheenTableCpu(size = 32, steps = 64): Float32Array {
  const fn = 'charlieSheenTableCpu';
  if (!Number.isInteger(size) || size < 2 || size > 256) fail(fn, `size must be an integer from 2 to 256, got ${String(size)}.`);
  if (!Number.isInteger(steps) || steps < 4 || steps > 1024) fail(fn, `steps must be an integer from 4 to 1024, got ${String(steps)}.`);
  const out = new Float32Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    const alpha = (j + 0.5) / size;
    const lambdas = Array.from({ length: size }, (_, i) => charlieSheenLambdaCpu((i + 0.5) / size, alpha, steps));
    const lambda = (mu: number) => {
      const x = Math.min(Math.max(mu * size - 0.5, 0), size - 1);
      const i = Math.floor(x);
      const t = x - i;
      // Below the first texel Lambda grows like 1 / mu: extrapolate with that shape, not a constant.
      if (mu * size < 0.5) return (1 + lambdas[0]!) * (0.5 / size / mu) - 1;
      return lambdas[i]! * (1 - t) + lambdas[Math.min(i + 1, size - 1)]! * t;
    };
    for (let i = 0; i < size; i++) {
      out.set([lambdas[i]!, charlieSheenAlbedoCpu((i + 0.5) / size, alpha, lambda, steps), 0, 1], (j * size + i) * 4);
    }
  }
  return out;
}

/** IEEE half bits of a float (round to nearest even, subnormals and infinities included). */
export function charlieSheenToHalf(value: number): number {
  const f32 = new Float32Array([value]);
  const bits = new Uint32Array(f32.buffer)[0]!;
  const sign = (bits >>> 16) & 0x8000;
  const exponent = (bits >>> 23) & 0xff;
  const mantissa = bits & 0x7fffff;
  if (exponent === 0xff) return sign | 0x7c00 | (mantissa ? 0x200 : 0);
  const e = exponent - 127 + 15;
  if (e >= 0x1f) return sign | 0x7c00;
  if (e <= 0) {
    if (e < -10) return sign;
    const m = (mantissa | 0x800000) >>> (1 - e);
    const half = m >>> 13;
    const rest = m & 0x1fff;
    return sign | (half + (rest > 0x1000 || (rest === 0x1000 && half & 1) ? 1 : 0));
  }
  const half = (e << 10) | (mantissa >>> 13);
  const rest = mantissa & 0x1fff;
  return sign | (half + (rest > 0x1000 || (rest === 0x1000 && half & 1) ? 1 : 0));
}

export interface CharlieSheenTableOptions {
  /** Width and height of the table, 2 to 256. Default 32. */
  readonly size?: number;
  /** Midpoint steps of each integral, 4 to 1024. Default 64. */
  readonly steps?: number;
  /** Label of the texture. Default `'charlie-sheen-table'`. */
  readonly label?: string;
}

export interface CharlieSheenTable {
  /** size x size rgba16float: (Lambda, E, 0, 1) at uv (mu, alpha). */
  readonly texture: Texture;
  /** Linear filtering, clamp to edge. */
  readonly sampler: GPUSampler;
  readonly size: number;
  /** Destroys the texture. Calling it again does nothing. */
  dispose(): void;
}

/** Computes the table on the CPU (about 0.3 s for 32 x 32) and uploads it. Throws before creating anything on a bad option. */
export function createCharlieSheenTable(gpu: Gpu, options: CharlieSheenTableOptions = {}): CharlieSheenTable {
  if (!options || typeof options !== 'object') fail('createCharlieSheenTable', `options must be an object, got ${String(options)}.`);
  const size = options.size ?? 32;
  const data = charlieSheenTableCpu(size, options.steps ?? 64);
  const halves = Uint16Array.from(data, charlieSheenToHalf);
  const table = texture(gpu, { kind: '2d', size: [size, size], format: 'rgba16float', usage: ['texture_binding', 'copy_dst', 'copy_src'], label: options.label ?? 'charlie-sheen-table' });
  gpu.gpu.queue.writeTexture({ texture: table.gpu }, halves, { bytesPerRow: size * 8 }, [size, size, 1]);
  let disposed = false;
  return {
    texture: table,
    sampler: sampler(gpu, { minFilter: 'linear', magFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' }),
    size,
    dispose() {
      if (disposed) return;
      disposed = true;
      table.destroy();
    },
  };
}
