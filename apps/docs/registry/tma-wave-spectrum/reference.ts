export type TmaParams = {
  windSpeed: number;
  fetch: number;
  depth: number;
  direction: number;
  swell: number;
  patchSize: number;
  seed: number;
};

export function tmaParams(options: Partial<TmaParams> = {}): TmaParams {
  function read(name: keyof TmaParams, fallback: number, min: number, max: number) {
    const value = options[name] === undefined ? fallback : options[name];
    if (!Number.isFinite(value) || value < min || value > max) throw new RangeError(`${name} must be in [${min}, ${max}]`);
    return value;
  }
  const seed = read('seed', 7919, 0, 0xffffffff);
  if (!Number.isInteger(seed)) throw new RangeError('seed must be an unsigned integer');
  return {
    seed,
    windSpeed: read('windSpeed', 10, 1, 50),
    fetch: read('fetch', 100000, 1000, 2000000),
    depth: read('depth', 50, 0.5, 5000),
    direction: read('direction', 0, -Math.PI, Math.PI),
    swell: read('swell', 0.4, 0, 1),
    patchSize: read('patchSize', 256, 16, 2048),
  };
}

const g = 9.81;
const peak = (p: TmaParams) => 22 * Math.cbrt(g ** 2 / (p.windSpeed * p.fetch));

// Normalise by integrating the lobe (eq. 43), independently of the shader's gamma ratio.
export function tmaDirectionalSpreading(omega: number, theta: number, params: TmaParams) {
  if (omega <= 0) return 0;
  const wp = peak(params);
  const ratio = omega / wp;
  const base = 11.5 * (wp * params.windSpeed / g) ** -2.5 * ratio ** (ratio <= 1 ? 5 : -2.5);
  const s = base + 16 * Math.tanh(1 / ratio) * params.swell ** 2;
  const lobe = (angle: number) => Math.abs(Math.cos(angle / 2)) ** (2 * s);
  // Quadratic change of variable concentrates samples near the fractional-power endpoint.
  const n = 1024;
  let sum = 1;
  for (let i = 1; i < n; i++) {
    const x = i / n;
    sum += (i % 2 ? 4 : 2) * x * lobe(Math.PI * (1 - x * x));
  }
  return lobe(theta - params.direction) / (4 * Math.PI * sum / (3 * n));
}

export function tmaSpectrum(k: readonly [number, number], params: TmaParams) {
  const magnitude = Math.hypot(...k);
  if (magnitude === 0) return 0;
  const kh = magnitude * params.depth;
  const w = Math.sqrt(g * magnitude * Math.tanh(kh));
  const wp = peak(params);
  const alpha = 0.076 * (params.windSpeed ** 2 / (params.fetch * g)) ** 0.22;
  const width = w <= wp ? 0.07 : 0.09;
  const r = Math.exp(-0.5 * ((w - wp) / (width * wp)) ** 2);
  const j = alpha * g ** 2 * Math.exp(-1.25 * (wp / w) ** 4) * 3.3 ** r / w ** 5;
  const x = w * Math.sqrt(params.depth / g);
  const phi = x <= 1 ? x ** 2 / 2 : 1 - Math.max(0, 2 - x) ** 2 / 2;
  const group = w / (2 * magnitude) * (1 + 2 * kh / Math.sinh(2 * kh));
  return j * phi * tmaDirectionalSpreading(w, Math.atan2(k[1], k[0]), params) * group / magnitude;
}
