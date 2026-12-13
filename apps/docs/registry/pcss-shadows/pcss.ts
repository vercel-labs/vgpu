// Progressive best-candidate disc, centre first. The search uses the first half.
export const pcssDisc: readonly (readonly [number, number])[] = [
  [0.0, 0.0],
  [-0.963271, -0.235662],
  [0.133669, -0.988703],
  [0.370695, 0.915662],
  [0.934962, -0.250773],
  [-0.678494, 0.595191],
  [-0.530528, -0.812671],
  [0.936667, 0.3315],
  [-0.195563, 0.972739],
  [0.402235, -0.362142],
  [0.421651, 0.299937],
  [-0.514728, 0.043738],
  [0.007168, -0.57059],
  [-0.023203, 0.477602],
  [0.741455, -0.631144],
  [-0.379174, -0.432162],
  [-0.842758, 0.269431],
  [0.718478, 0.673111],
  [-0.326447, 0.615106],
  [0.711771, 0.07876],
  [0.360757, -0.730547],
  [-0.695304, -0.526332],
  [0.264094, 0.578794],
  [-0.188377, -0.911581],
  [-0.250643, 0.270022],
  [-0.100093, -0.274564],
  [0.151717, 0.236852],
  [0.344378, -0.058764],
  [-0.54065, 0.316099],
  [0.661573, 0.421373],
  [-0.487996, 0.836869],
  [-0.682259, -0.231919],
];
export interface PcssOptions {
  near: number;
  width: number;
  lightRadius: number;
  bias: number;
}

export function pcssUniform(input: Partial<PcssOptions> = {}): PcssOptions {
  const values = { near: 1, width: 10, lightRadius: 0.1, bias: 0.002, ...input };
  for (const key of ['near', 'width', 'lightRadius', 'bias'] as const) {
    const positive = key === 'near' || key === 'width';
    const x = Math.fround(values[key]);
    if (!Number.isFinite(values[key]) || !Number.isFinite(x) || (positive ? x <= 0 : x < 0)) {
      throw new RangeError(`${key} must be finite and ${positive ? 'positive' : 'nonnegative'}`);
    }
  }
  return values;
}

type Depth = (u: number, v: number) => number;
type UV = readonly [number, number];
const rotated = ([c, s]: UV) => pcssDisc.map(([x, y]) => [x * c - y * s, x * s + y * c] as const);
const outside = (uv: UV) => uv.some((x) => x < 0 || x > 1);

/** Similar triangles on parallel planes, expressed as a fraction of the map width. */
export function pcssRadiusCpu(z: number, blocker: number, options: PcssOptions): number {
  if (blocker <= 0 || options.width <= 0) return 0;
  return (Math.max(0, z / blocker - 1) * Math.max(0, options.lightRadius)) / options.width;
}

export function pcfShadowCpu(depth: Depth, uv: UV, z: number, radiusUV: number, axis: UV = [1, 0]): number {
  if (outside(uv)) return 1;
  const r = Math.max(0, radiusUV);
  return rotated(axis).filter(([x, y]) => depth(uv[0] + x * r, uv[1] + y * r) >= z).length / pcssDisc.length;
}

/** Half a representable step plus the receiver plane's depth change over the footprint. */
export function pcssBiasCpu(receiver: number, slope: number, footprint: number, minimum: number, bits = 10) {
  const exponent = Math.max(bits === 10 ? -14 : -126, Math.floor(Math.log2(Math.abs(receiver))));
  return Math.max(minimum, 2 ** (exponent - bits - 1)) + Math.abs(slope) * Math.max(0, footprint);
}

export function pcssShadowCpu(
  depth: Depth,
  uv: UV,
  receiver: number,
  options: PcssOptions,
  axis: UV = [1, 0],
): number {
  if (outside(uv)) return 1;
  const z = receiver - (options.bias > 0 ? pcssBiasCpu(receiver, 0, 0, options.bias) : 0);
  const search = pcssRadiusCpu(z, options.near, options);
  const blockers = rotated(axis)
    .slice(0, 16)
    .map(([x, y]) => depth(uv[0] + x * search, uv[1] + y * search))
    .filter((d) => d < z);
  if (!blockers.length) return 1;
  const mean = blockers.reduce((a, b) => a + b) / blockers.length;
  return pcfShadowCpu(depth, uv, z, pcssRadiusCpu(z, mean, options), axis);
}
