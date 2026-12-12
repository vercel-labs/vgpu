/**
 * The terms of a GGX microfacet BRDF on the CPU: the TypeScript twins of `ggx-microfacet-brdf.wgsl`,
 * written from the contract, not from the shader, so the GPU tests can compare the two. Doubles.
 *
 * Conventions: unit vectors; `view` and `light` point away from the surface; H = normalize(V + L);
 * nv, nl, nh, vh, lh are dot products. `alpha` is the GGX width, alpha = roughness^2 (Burley 2012) for a
 * perceptual roughness in 0..1; every function takes alpha except `ggxBurleyDiffuseCpu`, which takes
 * the perceptual roughness as Burley does. Local (tangent-space) vectors are (tangent, bitangent, normal).
 *
 *   D(h)      = alpha^2 / (pi ((1 - nh^2) + nh^2 alpha^2)^2), 0 when N.H <= 0       (Walter et al. 2007)
 *   Vis       = G2 / (4 nl nv) = 0.5 / (nl sqrt(nv^2 (1 - a^2) + a^2) + nv sqrt(nl^2 (1 - a^2) + a^2))
 *                                                     (height-correlated Smith, Heitz 2014)
 *   G1(v)     = 2 nv / (nv + sqrt(a^2 + (1 - a^2) nv^2))
 *   F(c)      = f0 + (1 - f0) (1 - sat(c))^5                                   (Schlick 1994)
 *   diffuse   = (1 / pi) (1 + (F90 - 1)(1 - nl)^5)(1 + (F90 - 1)(1 - nv)^5), F90 = 0.5 + 2 r lh^2  (Burley 2012)
 *   specular  = D Vis F(vh), nv = max(N.V, 1e-4); 0 when N.L <= 0 or V = -L
 *   D_aniso   = 1 / (pi ax ay ((hx/ax)^2 + (hy/ay)^2 + hz^2)^2), 0 when hz <= 0
 *   Vis_aniso = 0.5 / (lz sqrt((ax vx)^2 + (ay vy)^2 + vz^2) + vz sqrt((ax lx)^2 + (ay ly)^2 + lz^2))
 *   specular_aniso = D_aniso Vis_aniso F(vh), vz = max(vz, 1e-4); 0 when lz <= 0 or V = -L
 *
 * Every function throws a RangeError naming the argument when a vector is not three finite numbers, a
 * number is not finite, or alpha is not above 0, before computing anything.
 */

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const saturate = (x: number) => Math.min(Math.max(x, 0), 1);

function vector(fn: string, name: string, value: unknown): Vec3 {
  if (!Array.isArray(value) || value.length !== 3 || !value.every((x) => typeof x === 'number' && Number.isFinite(x))) {
    throw new RangeError(`${fn}: ${name} must be three finite numbers, got ${JSON.stringify(value)}.`);
  }
  return value as Vec3;
}

function number(fn: string, name: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError(`${fn}: ${name} must be a finite number, got ${String(value)}.`);
  }
  return value;
}

function alphaOf(fn: string, name: string, value: unknown): number {
  const a = number(fn, name, value);
  if (a <= 0) throw new RangeError(`${fn}: ${name} must be above 0, got ${a}.`);
  return a;
}

/** The GGX alpha of a perceptual roughness: roughness^2 (Burley 2012). */
export function ggxAlphaFromRoughness(roughness: number): number {
  const r = number('ggxAlphaFromRoughness', 'roughness', roughness);
  if (r < 0) throw new RangeError(`ggxAlphaFromRoughness: roughness must be 0 or more, got ${r}.`);
  return r * r;
}

/** GGX normal distribution D for the microfacet normal `halfVector` around `normal`; 0 when N.H <= 0. */
export function ggxDistributionCpu(normal: Vec3, halfVector: Vec3, alpha: number): number {
  const n = vector('ggxDistributionCpu', 'normal', normal);
  const h = vector('ggxDistributionCpu', 'halfVector', halfVector);
  const a = alphaOf('ggxDistributionCpu', 'alpha', alpha);
  const ndh = dot(n, h);
  if (ndh <= 0) return 0;
  const nh = Math.min(ndh, 1);
  const d = 1 - nh * nh + nh * nh * a * a;
  return (a * a) / (Math.PI * d * d);
}

/** Height-correlated Smith visibility G2 / (4 nl nv). */
export function ggxVisibilityCpu(nv: number, nl: number, alpha: number): number {
  const v = number('ggxVisibilityCpu', 'nv', nv);
  const l = number('ggxVisibilityCpu', 'nl', nl);
  const a2 = alphaOf('ggxVisibilityCpu', 'alpha', alpha) ** 2;
  return 0.5 / (l * Math.sqrt(v * v * (1 - a2) + a2) + v * Math.sqrt(l * l * (1 - a2) + a2));
}

/** Smith masking G1 of one direction at cosine `nv`. */
export function ggxSmithG1Cpu(nv: number, alpha: number): number {
  const v = number('ggxSmithG1Cpu', 'nv', nv);
  const a2 = alphaOf('ggxSmithG1Cpu', 'alpha', alpha) ** 2;
  return (2 * v) / (v + Math.sqrt(a2 + (1 - a2) * v * v));
}

/** Schlick's Fresnel for one reflectance at normal incidence; the cosine is clamped to 0..1. */
export function ggxSchlickFresnelCpu(cosTheta: number, f0: number): number {
  const c = number('ggxSchlickFresnelCpu', 'cosTheta', cosTheta);
  const f = number('ggxSchlickFresnelCpu', 'f0', f0);
  return f + (1 - f) * (1 - saturate(c)) ** 5;
}

/** Schlick's Fresnel for a colour f0 (a metal). */
export function ggxSchlickFresnelRgbCpu(cosTheta: number, f0: Vec3): Vec3 {
  const c = number('ggxSchlickFresnelRgbCpu', 'cosTheta', cosTheta);
  const f = vector('ggxSchlickFresnelRgbCpu', 'f0', f0);
  const w = (1 - saturate(c)) ** 5;
  return [f[0] + (1 - f[0]) * w, f[1] + (1 - f[1]) * w, f[2] + (1 - f[2]) * w];
}

/** Burley's diffuse factor (multiply by the albedo): `roughness` is perceptual, not alpha. */
export function ggxBurleyDiffuseCpu(nv: number, nl: number, lh: number, roughness: number): number {
  const v = number('ggxBurleyDiffuseCpu', 'nv', nv);
  const l = number('ggxBurleyDiffuseCpu', 'nl', nl);
  const h = number('ggxBurleyDiffuseCpu', 'lh', lh);
  const r = number('ggxBurleyDiffuseCpu', 'roughness', roughness);
  const f90 = 0.5 + 2 * r * h * h;
  const lightScatter = 1 + (f90 - 1) * (1 - saturate(l)) ** 5;
  const viewScatter = 1 + (f90 - 1) * (1 - saturate(v)) ** 5;
  return (lightScatter * viewScatter) / Math.PI;
}

/** The specular BRDF D Vis F(vh) for a colour f0 (multiply by nl and the light). */
export function ggxSpecularCpu(normal: Vec3, view: Vec3, light: Vec3, alpha: number, f0: Vec3): Vec3 {
  const n = vector('ggxSpecularCpu', 'normal', normal);
  const v = vector('ggxSpecularCpu', 'view', view);
  const l = vector('ggxSpecularCpu', 'light', light);
  const a = alphaOf('ggxSpecularCpu', 'alpha', alpha);
  const f = vector('ggxSpecularCpu', 'f0', f0);
  const sum: Vec3 = [v[0] + l[0], v[1] + l[1], v[2] + l[2]];
  const length2 = dot(sum, sum);
  const ndl = dot(n, l);
  if (ndl <= 0 || length2 < 1e-8) return [0, 0, 0];
  const h: Vec3 = [sum[0] / Math.sqrt(length2), sum[1] / Math.sqrt(length2), sum[2] / Math.sqrt(length2)];
  const nv = Math.max(dot(n, v), 1e-4);
  const nl = saturate(ndl);
  const scale = ggxDistributionCpu(n, h, a) * ggxVisibilityCpu(nv, nl, a);
  const fresnel = ggxSchlickFresnelRgbCpu(dot(v, h), f);
  return [scale * fresnel[0], scale * fresnel[1], scale * fresnel[2]];
}

/** Anisotropic GGX D for a microfacet normal in the local frame (tangent, bitangent, normal). */
export function ggxAnisotropicDistributionCpu(halfLocal: Vec3, alpha: Vec2): number {
  const h = vector('ggxAnisotropicDistributionCpu', 'halfLocal', halfLocal);
  const ax = alphaOf('ggxAnisotropicDistributionCpu', 'alpha[0]', alpha?.[0]);
  const ay = alphaOf('ggxAnisotropicDistributionCpu', 'alpha[1]', alpha?.[1]);
  if (h[2] <= 0) return 0;
  const d = (h[0] / ax) ** 2 + (h[1] / ay) ** 2 + h[2] ** 2;
  return 1 / (Math.PI * ax * ay * d * d);
}

/** Anisotropic height-correlated Smith visibility, view and light in the local frame, both with z > 0. */
export function ggxAnisotropicVisibilityCpu(viewLocal: Vec3, lightLocal: Vec3, alpha: Vec2): number {
  const v = vector('ggxAnisotropicVisibilityCpu', 'viewLocal', viewLocal);
  const l = vector('ggxAnisotropicVisibilityCpu', 'lightLocal', lightLocal);
  const ax = alphaOf('ggxAnisotropicVisibilityCpu', 'alpha[0]', alpha?.[0]);
  const ay = alphaOf('ggxAnisotropicVisibilityCpu', 'alpha[1]', alpha?.[1]);
  const lambdaV = Math.hypot(ax * v[0], ay * v[1], v[2]);
  const lambdaL = Math.hypot(ax * l[0], ay * l[1], l[2]);
  return 0.5 / (l[2] * lambdaV + v[2] * lambdaL);
}

/** The anisotropic specular BRDF D Vis F(vh), view and light in the local frame (multiply by light.z and the light). */
export function ggxAnisotropicSpecularCpu(viewLocal: Vec3, lightLocal: Vec3, alpha: Vec2, f0: Vec3): Vec3 {
  const fn = 'ggxAnisotropicSpecularCpu';
  const v = vector(fn, 'viewLocal', viewLocal);
  const l = vector(fn, 'lightLocal', lightLocal);
  alphaOf(fn, 'alpha[0]', alpha?.[0]);
  alphaOf(fn, 'alpha[1]', alpha?.[1]);
  const f = vector(fn, 'f0', f0);
  const sum: Vec3 = [v[0] + l[0], v[1] + l[1], v[2] + l[2]];
  const length2 = dot(sum, sum);
  if (l[2] <= 0 || length2 < 1e-8) return [0, 0, 0];
  const h: Vec3 = [sum[0] / Math.sqrt(length2), sum[1] / Math.sqrt(length2), sum[2] / Math.sqrt(length2)];
  const scale =
    ggxAnisotropicDistributionCpu(h, alpha) * ggxAnisotropicVisibilityCpu([v[0], v[1], Math.max(v[2], 1e-4)], l, alpha);
  const fresnel = ggxSchlickFresnelRgbCpu(dot(v, h), f);
  return [scale * fresnel[0], scale * fresnel[1], scale * fresnel[2]];
}
