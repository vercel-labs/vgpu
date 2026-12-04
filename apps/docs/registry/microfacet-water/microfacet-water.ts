/**
 * The colour of deep open water, on the CPU. The same formulas as `microfacet-water.wgsl`, written
 * from contract section 3 (not from the shader) so the two can be compared. Doubles, no validation,
 * no normalisation: the caller passes unit vectors.
 *
 * Conventions: y up; `view` points from the surface to the eye; `sunDirection` points from the
 * surface to the sun; radiance in, radiance out, linear.
 *
 *   N, V, L; H = normalize(V + L); nv = max(N.V, 1e-4); nl = sat(N.L); nh = sat(N.H); vh = sat(V.H)
 *   a = roughness^2
 *   Fresnel(c) = f0 + (1 - f0) (1 - c)^5                         (Schlick 1994)
 *   D   = a^2 / (pi (nh^2 (a^2 - 1) + 1)^2)                      (GGX, Walter et al. 2007)
 *   Vis = 0.5 / (nl sqrt(nv^2 (1 - a^2) + a^2) + nv sqrt(nl^2 (1 - a^2) + a^2))   (Heitz 2014)
 *   sunSpecular = sunLight D Vis Fresnel(vh) nl
 *   body        = scatterColor (skyAmbient + sunLight nl / pi)
 *   crest       = scatterColor sunLight crestStrength sat(height / crestHeight)
 *                 sat(V.-L)^4 (0.5 - 0.5 N.L)^2
 *   water       = Fresnel(nv) skyReflection + sunSpecular + (1 - Fresnel(nv)) (body + crest)
 *   colour      = mix(water, foamColor (skyAmbient + sunLight nl / pi), sat(foam))
 */

type Vec3 = [number, number, number];

export interface MicrofacetWaterOptions {
  /** Colour of the water body, linear. */
  scatterColor: Vec3;
  /** Perceptual roughness of the surface, 0.08 to 1. The GGX `a` is its square. */
  roughness: number;
  /** Colour of the foam layer, linear. */
  foamColor: Vec3;
  /** Reflectance at normal incidence. 0.02 for an air-water boundary. */
  f0: number;
  /** Strength of the glow of wave tops with the sun behind them. */
  crestStrength: number;
  /** Height in metres at which that glow is complete. */
  crestHeight: number;
}

/** The value `set()` accepts for a uniform of type `MicrofacetWater`. */
export interface MicrofacetWaterValue extends MicrofacetWaterOptions {
  _pad0: 0;
  _pad1: 0;
}

/** What the caller measured for one pixel; the TypeScript form of `MicrofacetWaterLight`. */
export interface MicrofacetWaterLight {
  /** Unit vector from the surface towards the sun. */
  sunDirection: Vec3;
  /** Sun illuminance on a surface facing it. */
  sunLight: Vec3;
  /** Sky radiance (no sun disc) from the direction `microfacetWaterReflect` returns. */
  skyReflection: Vec3;
  /** Sky irradiance on a horizontal surface divided by pi (no sun). */
  skyAmbient: Vec3;
}

export const MICROFACET_WATER_DEFAULTS: Readonly<MicrofacetWaterOptions> = Object.freeze({
  scatterColor: Object.freeze([0.004, 0.016, 0.047]) as unknown as Vec3,
  roughness: 0.2,
  foamColor: Object.freeze([0.85, 0.85, 0.85]) as unknown as Vec3,
  f0: 0.02,
  crestStrength: 2,
  crestHeight: 2,
});

const ROUGHNESS_MIN = 0.08;

function checkNumber(name: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError(`microfacetWaterUniform: ${name} must be a finite number, got ${String(value)}.`);
  }
  return value;
}

function checkColor(name: string, value: unknown): Vec3 {
  if (!Array.isArray(value) || value.length !== 3) {
    throw new RangeError(`microfacetWaterUniform: ${name} must be three numbers, got ${JSON.stringify(value)}.`);
  }
  const channels = value.map((channel, index) => {
    const number = checkNumber(`${name}[${index}]`, channel);
    if (number < 0) throw new RangeError(`microfacetWaterUniform: ${name}[${index}] must not be negative, got ${number}.`);
    return number;
  });
  return [channels[0]!, channels[1]!, channels[2]!];
}

/**
 * The `MicrofacetWater` uniform for `set()`: the defaults overridden by `options`. Throws a
 * `RangeError` naming the field for a value the shader cannot compute within its tolerance.
 * Returns new arrays on every call.
 */
export function microfacetWaterUniform(options: Partial<MicrofacetWaterOptions> = {}): MicrofacetWaterValue {
  const d = MICROFACET_WATER_DEFAULTS;
  const scatterColor = checkColor('scatterColor', options.scatterColor ?? d.scatterColor);
  const foamColor = checkColor('foamColor', options.foamColor ?? d.foamColor);
  const roughness = checkNumber('roughness', options.roughness ?? d.roughness);
  const f0 = checkNumber('f0', options.f0 ?? d.f0);
  const crestStrength = checkNumber('crestStrength', options.crestStrength ?? d.crestStrength);
  const crestHeight = checkNumber('crestHeight', options.crestHeight ?? d.crestHeight);
  if (roughness < ROUGHNESS_MIN || roughness > 1) {
    throw new RangeError(`microfacetWaterUniform: roughness must be between ${ROUGHNESS_MIN} and 1, got ${roughness}.`);
  }
  if (f0 < 0 || f0 > 1) throw new RangeError(`microfacetWaterUniform: f0 must be between 0 and 1, got ${f0}.`);
  // The shader divides by the f32 value: 1e-46 is above 0 as a double and is 0 as an f32.
  if (Math.fround(crestHeight) <= 0) throw new RangeError(`microfacetWaterUniform: crestHeight must be above 0, got ${crestHeight}.`);
  if (crestStrength < 0) throw new RangeError(`microfacetWaterUniform: crestStrength must not be negative, got ${crestStrength}.`);
  return { scatterColor, roughness, foamColor, f0, crestStrength, crestHeight, _pad0: 0, _pad1: 0 };
}

// --- CPU twins ---------------------------------------------------------------------------------

const saturate = (x: number): number => Math.min(Math.max(x, 0), 1);
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Schlick's approximation, `cosTheta` clamped to 0..1. */
export function microfacetWaterFresnelCpu(cosTheta: number, f0: number): number {
  return f0 + (1 - f0) * (1 - saturate(cosTheta)) ** 5;
}

/** `reflect(-view, normal)`; a result below the horizon is lifted to `y = 0.02` and renormalised. */
export function microfacetWaterReflectCpu(normal: Vec3, view: Vec3): Vec3 {
  const d = 2 * dot(normal, view);
  const x = d * normal[0] - view[0];
  const y = d * normal[1] - view[1];
  const z = d * normal[2] - view[2];
  if (y >= 0.02) return [x, y, z];
  const length = Math.hypot(x, 0.02, z);
  return [x / length, 0.02 / length, z / length];
}

/**
 * The CPU twin of `microfacetWaterFilteredRoughness`: a roughness that includes waves too small to draw,
 * `min((roughness^4 + 2 max(lostVariance, 0))^(1/4), max(roughness, 1))` (two square roots). `lostVariance`
 * is a mean per-axis slope variance (`fftOceanCascadesLostVariance`). Never below `roughness`; at most 1
 * unless `roughness` is already above 1, which comes back unchanged. No input check, throws nothing.
 *
 * GGX's `alpha = roughness^2`, so `alpha^2 = roughness^4` grows by the total (two-axis) slope variance
 * `2 lostVariance`: Tokuyoshi and Kaplanyan, "Improved Geometric Specular Antialiasing" (I3D 2019).
 */
export function microfacetWaterFilteredRoughnessCpu(roughness: number, lostVariance: number): number {
  const r2 = roughness * roughness;
  return Math.min(Math.sqrt(Math.sqrt(r2 * r2 + 2 * Math.max(lostVariance, 0))), Math.max(roughness, 1));
}

/** Sun glitter, a radiance: `sunLight * D * Vis * F * nl`; `[0, 0, 0]` when the sun is below the surface or `V = -L`. */
export function microfacetWaterSunSpecularCpu(
  options: MicrofacetWaterOptions,
  normal: Vec3,
  view: Vec3,
  sunDirection: Vec3,
  sunLight: Vec3,
): Vec3 {
  const sum: Vec3 = [view[0] + sunDirection[0], view[1] + sunDirection[1], view[2] + sunDirection[2]];
  const sumLength2 = dot(sum, sum);
  if (dot(normal, sunDirection) <= 0 || sumLength2 < 1e-8) return [0, 0, 0];
  const sumLength = Math.sqrt(sumLength2);
  const h: Vec3 = [sum[0] / sumLength, sum[1] / sumLength, sum[2] / sumLength];
  const nv = Math.max(dot(normal, view), 1e-4);
  const nl = saturate(dot(normal, sunDirection));
  const nh = saturate(dot(normal, h));
  const vh = saturate(dot(view, h));
  const a = options.roughness * options.roughness;
  const a2 = a * a;
  const t = nh * nh * (a2 - 1) + 1;
  const d = a2 / (Math.PI * t * t);
  const vis = 0.5 / (nl * Math.sqrt(nv * nv * (1 - a2) + a2) + nv * Math.sqrt(nl * nl * (1 - a2) + a2));
  const scale = d * vis * microfacetWaterFresnelCpu(vh, options.f0) * nl;
  return [sunLight[0] * scale, sunLight[1] * scale, sunLight[2] * scale];
}

/** The water without foam: reflected sky and sun, plus the light scattered back out of the water body. */
export function microfacetWaterWaterCpu(
  options: MicrofacetWaterOptions,
  light: MicrofacetWaterLight,
  normal: Vec3,
  view: Vec3,
  height: number,
): Vec3 {
  const { sunDirection, sunLight, skyReflection, skyAmbient } = light;
  const nv = Math.max(dot(normal, view), 1e-4);
  const nlRaw = dot(normal, sunDirection);
  const nl = saturate(nlRaw);
  const fresnel = microfacetWaterFresnelCpu(nv, options.f0);
  const specular = microfacetWaterSunSpecularCpu(options, normal, view, sunDirection, sunLight);
  const towardsSun = saturate(-dot(view, sunDirection));
  const crestShape =
    options.crestStrength *
    saturate(height / options.crestHeight) *
    towardsSun ** 4 *
    (0.5 - 0.5 * nlRaw) ** 2;
  const result: Vec3 = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const body = options.scatterColor[c]! * (skyAmbient[c]! + (sunLight[c]! * nl) / Math.PI);
    const crest = options.scatterColor[c]! * sunLight[c]! * crestShape;
    result[c] = fresnel * skyReflection[c]! + specular[c]! + (1 - fresnel) * (body + crest);
  }
  return result;
}

/** The water with a diffuse white foam layer of amount `foam` (0 none, 1 full) mixed over it. */
export function microfacetWaterColorCpu(
  options: MicrofacetWaterOptions,
  light: MicrofacetWaterLight,
  normal: Vec3,
  view: Vec3,
  height: number,
  foam: number,
): Vec3 {
  const water = microfacetWaterWaterCpu(options, light, normal, view, height);
  const nl = saturate(dot(normal, light.sunDirection));
  const amount = saturate(foam);
  const result: Vec3 = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const foamLit = options.foamColor[c]! * (light.skyAmbient[c]! + (light.sunLight[c]! * nl) / Math.PI);
    result[c] = water[c]! * (1 - amount) + foamLit * amount;
  }
  return result;
}
