/**
 * The Hosek-Wilkie clear sky on the CPU: the state the shader reads (`HosekWilkieSkyState`), built from
 * the authors' fitted RGB coefficients (`./hosek-wilkie-sky-data.ts`, BSD notice there), and the
 * radiance of the sky in any direction, written from the paper's equations, not from the shader.
 * Doubles.
 *
 * L. Hosek, A. Wilkie, "An Analytic Model for Full Spectral Sky-Dome Radiance", SIGGRAPH 2012, eq. 9:
 *
 *   F(theta, gamma) = (1 + A exp(B / (cos theta + 0.01)))
 *                   * (C + D exp(E gamma) + F cos^2 gamma + G chi(H, gamma) + I sqrt(cos theta))
 *   chi(H, gamma)   = (1 + cos^2 gamma) / (1 + H^2 - 2 H cos gamma)^(3/2)
 *   L(theta, gamma) = F(theta, gamma) L_M            (per channel, linear sRGB primaries)
 *
 * The fit dips below 0 near the horizon, away from a sun under about 10 degrees (0.02% of a dense
 * grid over the fitted range, down to -0.39): the radiance functions clamp at 0, F does not.
 *
 * theta: angle between the view direction and the zenith; gamma: angle between the view direction
 * and the sun. Each of A..I and L_M is fitted per channel, turbidity (1..10) and ground albedo (0, 1)
 * as a quintic Bezier curve in x = (sunElevation / (pi / 2))^(1/3); a state blends the curves linearly
 * in turbidity and albedo. Axes: y up; directions are unit vectors from the viewer.
 */
import { HOSEK_WILKIE_SKY_COEFFICIENTS, HOSEK_WILKIE_SKY_RADIANCES } from './hosek-wilkie-sky-data';

export type Vec3 = [number, number, number];

export interface HosekWilkieSkyOptions {
  /** Unit vector (normalised here) from the viewer towards the sun, y up. Below the horizon it is lifted onto it. */
  sunDirection: readonly [number, number, number];
  /** Haze, 1 (very clear) to 10 (hazy). Default 3. */
  turbidity?: number;
  /** Ground albedo, 0 to 1, one number or one per channel. Default 0.1. */
  albedo?: number | readonly [number, number, number];
}

/** The value `set()` accepts for a uniform of type `HosekWilkieSkyState` (176 bytes). */
export interface HosekWilkieSkyStateValue {
  a: Vec3; _pad0: number;
  b: Vec3; _pad1: number;
  c: Vec3; _pad2: number;
  d: Vec3; _pad3: number;
  e: Vec3; _pad4: number;
  f: Vec3; _pad5: number;
  g: Vec3; _pad6: number;
  h: Vec3; _pad7: number;
  i: Vec3; _pad8: number;
  /** L_M: the overall radiance of each channel. */
  radiance: Vec3; _pad9: number;
  /** Unit vector towards the sun; a sun below the horizon is lifted onto it. */
  sunDirection: Vec3; _pad10: number;
}

export const HOSEK_WILKIE_SKY_DEFAULTS = Object.freeze({ turbidity: 3, albedo: 0.1 });

/** Order of the nine parameters in the authors' tables. */
const PARAMETER_ORDER = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'i', 'h'] as const;

const fail = (message: string): never => {
  throw new RangeError(`hosekWilkieSkyState: ${message}`);
};

function finite(name: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(`${name} must be a finite number, got ${String(value)}.`);
  return value as number;
}

function unitSun(direction: unknown): Vec3 {
  if (!Array.isArray(direction) || direction.length !== 3) fail(`sunDirection must be three numbers, got ${JSON.stringify(direction)}.`);
  const d = (direction as unknown[]).map((v, i) => finite(`sunDirection[${i}]`, v));
  const length = Math.hypot(d[0]!, d[1]!, d[2]!);
  if (!(length > 1e-6)) fail(`sunDirection must not be zero, got ${JSON.stringify(direction)}.`);
  return [d[0]! / length, d[1]! / length, d[2]! / length];
}

/** The quintic Bezier of the six control points `table[offset + k * stride]`, at x. */
function bezier(table: readonly number[], offset: number, stride: number, x: number): number {
  const weights = [(1 - x) ** 5, 5 * (1 - x) ** 4 * x, 10 * (1 - x) ** 3 * x ** 2, 10 * (1 - x) ** 2 * x ** 3, 5 * (1 - x) * x ** 4, x ** 5];
  let sum = 0;
  for (let k = 0; k < 6; k++) sum += weights[k]! * table[offset + k * stride]!;
  return sum;
}

/**
 * The value at (turbidity, albedo, x) of one fitted quantity: `block` is the size of one
 * (albedo, turbidity) block of the table, `stride` the distance between control points, `parameter`
 * the offset inside a control point.
 */
function blend(table: readonly number[], block: number, stride: number, parameter: number, turbidity: number, albedo: number, x: number): number {
  const low = Math.min(Math.floor(turbidity), 10);
  const t = turbidity - low;
  const at = (albedoIndex: number, turbidityIndex: number) => bezier(table, albedoIndex * 10 * block + (turbidityIndex - 1) * block + parameter, stride, x);
  let value = (1 - albedo) * (1 - t) * at(0, low) + albedo * (1 - t) * at(1, low);
  if (low < 10) value += (1 - albedo) * t * at(0, low + 1) + albedo * t * at(1, low + 1);
  return value;
}

/**
 * The `HosekWilkieSkyState` uniform for a sun direction, turbidity and albedo. Throws a `RangeError`
 * naming the field, and returns nothing, for a value outside the fitted range. New arrays every call.
 */
export function hosekWilkieSkyState(options: HosekWilkieSkyOptions): HosekWilkieSkyStateValue {
  const sunDirection = unitSun(options.sunDirection);
  const turbidity = finite('turbidity', options.turbidity ?? HOSEK_WILKIE_SKY_DEFAULTS.turbidity);
  if (turbidity < 1 || turbidity > 10) fail(`turbidity must be between 1 and 10, got ${turbidity}.`);
  const albedoOption = options.albedo ?? HOSEK_WILKIE_SKY_DEFAULTS.albedo;
  let albedo: Vec3;
  if (typeof albedoOption === 'number') {
    const a = finite('albedo', albedoOption);
    albedo = [a, a, a];
  } else {
    if (!Array.isArray(albedoOption) || albedoOption.length !== 3) fail(`albedo must be a number or three numbers, got ${JSON.stringify(albedoOption)}.`);
    albedo = [finite('albedo[0]', albedoOption[0]), finite('albedo[1]', albedoOption[1]), finite('albedo[2]', albedoOption[2])];
  }
  albedo.forEach((a, i) => {
    if (a < 0 || a > 1) fail(`albedo${typeof albedoOption === 'number' ? '' : `[${i}]`} must be between 0 and 1, got ${a}.`);
  });
  const elevation = Math.asin(Math.min(Math.max(sunDirection[1], 0), 1));
  // A sun below the horizon is lifted onto it, so the glow sits where the state's sky puts the sun.
  const horizontal = Math.hypot(sunDirection[0], sunDirection[2]);
  if (sunDirection[1] < 0 && !(horizontal > 1e-6)) fail(`sunDirection must not point straight down, got ${JSON.stringify(options.sunDirection)}.`);
  const sun: Vec3 = sunDirection[1] < 0 ? [sunDirection[0] / horizontal, 0, sunDirection[2] / horizontal] : sunDirection;
  const x = Math.cbrt(elevation / (Math.PI / 2));
  const parameters = PARAMETER_ORDER.map((_, p) =>
    [0, 1, 2].map((channel) => blend(HOSEK_WILKIE_SKY_COEFFICIENTS[channel]!, 54, 9, p, turbidity, albedo[channel]!, x)) as Vec3,
  );
  const byName = Object.fromEntries(PARAMETER_ORDER.map((name, p) => [name, parameters[p]!])) as Record<(typeof PARAMETER_ORDER)[number], Vec3>;
  const radiance = [0, 1, 2].map((channel) => blend(HOSEK_WILKIE_SKY_RADIANCES[channel]!, 6, 1, 0, turbidity, albedo[channel]!, x)) as Vec3;
  return {
    a: byName.a, _pad0: 0,
    b: byName.b, _pad1: 0,
    c: byName.c, _pad2: 0,
    d: byName.d, _pad3: 0,
    e: byName.e, _pad4: 0,
    f: byName.f, _pad5: 0,
    g: byName.g, _pad6: 0,
    h: byName.h, _pad7: 0,
    i: byName.i, _pad8: 0,
    radiance, _pad9: 0,
    sunDirection: sun, _pad10: 0,
  };
}

// --- CPU twins ---------------------------------------------------------------------------------

/** chi(H, gamma) per channel. */
export function hosekWilkieSkyChiCpu(h: Vec3, cosGamma: number): Vec3 {
  return h.map((g) => (1 + cosGamma * cosGamma) / (1 + g * g - 2 * g * cosGamma) ** 1.5) as Vec3;
}

/** F(theta, gamma) per channel, cos theta clamped to 0..1. */
export function hosekWilkieSkyDistributionCpu(state: HosekWilkieSkyStateValue, cosTheta: number, gamma: number): Vec3 {
  const c = Math.min(Math.max(cosTheta, 0), 1);
  const cosGamma = Math.cos(gamma);
  const chi = hosekWilkieSkyChiCpu(state.h, cosGamma);
  return [0, 1, 2].map((k) => {
    const first = 1 + state.a[k]! * Math.exp(state.b[k]! / (c + 0.01));
    const second = state.c[k]! + state.d[k]! * Math.exp(state.e[k]! * gamma) + state.f[k]! * cosGamma * cosGamma + state.g[k]! * chi[k]! + state.i[k]! * Math.sqrt(c);
    return first * second;
  }) as Vec3;
}

/** L(theta, gamma) = max(F(theta, gamma) L_M, 0), angles in radians: the fit dips below 0 near the horizon at a low sun. */
export function hosekWilkieSkyRadianceAnglesCpu(state: HosekWilkieSkyStateValue, theta: number, gamma: number): Vec3 {
  const f = hosekWilkieSkyDistributionCpu(state, Math.cos(theta), gamma);
  return [Math.max(f[0] * state.radiance[0], 0), Math.max(f[1] * state.radiance[1], 0), Math.max(f[2] * state.radiance[2], 0)];
}

/**
 * The sky's radiance from the unit `direction` (from the viewer), y up. Below the horizon the
 * direction counts as on it (cos theta = 0); gamma is measured to `state.sunDirection`.
 */
export function hosekWilkieSkyRadianceCpu(state: HosekWilkieSkyStateValue, direction: Vec3): Vec3 {
  const s = state.sunDirection;
  const dot = direction[0] * s[0] + direction[1] * s[1] + direction[2] * s[2];
  const cross = Math.hypot(direction[1] * s[2] - direction[2] * s[1], direction[2] * s[0] - direction[0] * s[2], direction[0] * s[1] - direction[1] * s[0]);
  const gamma = Math.atan2(cross, dot);
  const f = hosekWilkieSkyDistributionCpu(state, direction[1], gamma);
  return [Math.max(f[0] * state.radiance[0], 0), Math.max(f[1] * state.radiance[1], 0), Math.max(f[2] * state.radiance[2], 0)];
}
