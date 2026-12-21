/**
 * Importance sampling of the GGX visible normals on the CPU: the TypeScript twins of
 * `ggx-vndf-sampling.wgsl`, written from the contract, not from the shader. Doubles. The method is
 * that of E. Heitz, "Sampling the GGX Distribution of Visible Normals", JCGT 7(4), 2018,
 * https://jcgt.org/published/0007/04/01/; the sampler is written from its geometry.
 *
 * Every vector is in the local frame (tangent, bitangent, normal): the surface normal is (0, 0, 1).
 * `view` points away from the surface with z > 0; `alpha` = (alpha_x, alpha_y), the GGX widths along
 * the tangent and the bitangent (alpha = roughness^2, as in ggx-microfacet-brdf); `u` two uniform
 * numbers in [0, 1).
 *
 *   Vh = normalize(ax vx, ay vy, vz)                              stretch: the surface becomes a unit hemisphere
 *   l = |Vh.xy|; E1 = (-Vh.y, Vh.x, 0) / l, E2 = (-Vh.z Vh.xy / l, l); E1 = x, E2 = y when l = 0
 *   (a, y) = sqrt(u1) (cos 2 pi u2, sin 2 pi u2), c = sqrt(1 - a^2)   a point of the unit disc and its half chord
 *   b = ((1 + Vh.z) y + (1 - Vh.z) c) / 2                          the chord from -Vh.z c to c: what the view sees
 *   Nh = a E1 + b E2 + sqrt(max(0, 1 - a^2 - b^2)) Vh              back onto the hemisphere
 *   Ne = normalize(ax Nh.x, ay Nh.y, max(0, Nh.z))                 unstretch
 *   G1(v) = 2 vz / (vz + |(ax vx, ay vy, vz)|)
 *   pdf(Ne) = G1(V) max(0, V.Ne) D(Ne) / vz                        (density over normals, per sr)
 *   L = reflect(-V, Ne) = 2 (V.Ne) Ne - V,  pdf(L) = pdf(Ne) / (4 V.Ne)
 *
 * Every function throws a RangeError naming the argument when a vector is not finite, view.z <= 0,
 * an alpha is not above 0, or a u is outside [0, 1), before computing anything.
 */

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

function vector(fn: string, name: string, value: unknown, length: 2 | 3): number[] {
  if (!Array.isArray(value) || value.length !== length || !value.every((x) => typeof x === 'number' && Number.isFinite(x))) {
    throw new RangeError(`${fn}: ${name} must be ${length} finite numbers, got ${JSON.stringify(value)}.`);
  }
  return value as number[];
}

function checkView(fn: string, view: unknown): Vec3 {
  const v = vector(fn, 'view', view, 3) as Vec3;
  if (v[2] <= 0) throw new RangeError(`${fn}: view.z must be above 0 (the view above the surface), got ${v[2]}.`);
  return v;
}

function checkAlpha(fn: string, alpha: unknown): Vec2 {
  const a = vector(fn, 'alpha', alpha, 2) as Vec2;
  a.forEach((x, i) => {
    if (x <= 0) throw new RangeError(`${fn}: alpha[${i}] must be above 0, got ${x}.`);
  });
  return a;
}

const normalize = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** A visible normal of the GGX surface seen from `view`, for the uniform numbers `u`. */
export function ggxSampleVisibleNormalCpu(view: Vec3, alpha: Vec2, u: Vec2): Vec3 {
  const fn = 'ggxSampleVisibleNormalCpu';
  const v = checkView(fn, view);
  const a = checkAlpha(fn, alpha);
  const uu = vector(fn, 'u', u, 2);
  uu.forEach((x, i) => {
    if (x < 0 || x >= 1) throw new RangeError(`${fn}: u[${i}] must be in [0, 1), got ${x}.`);
  });
  const vh = normalize([a[0] * v[0], a[1] * v[1], v[2]]);
  // Two axes across the stretched view: e1 level with the surface, e2 the one that climbs.
  const l = Math.hypot(vh[0], vh[1]);
  const e1: Vec3 = l > 0 ? [-vh[1] / l, vh[0] / l, 0] : [1, 0, 0];
  const e2: Vec3 = l > 0 ? [(-vh[2] * vh[0]) / l, (-vh[2] * vh[1]) / l, l] : [0, 1, 0];
  // A point of the unit disc, then its second coordinate moved onto the visible part of its chord.
  const radius = Math.sqrt(uu[0]!);
  const angle = 2 * Math.PI * uu[1]!;
  const x = radius * Math.cos(angle);
  const chord = Math.sqrt(1 - x * x);
  const b = 0.5 * ((1 + vh[2]) * radius * Math.sin(angle) + (1 - vh[2]) * chord);
  const height = Math.sqrt(Math.max(0, 1 - x * x - b * b));
  const nh = [0, 1, 2].map((i) => x * e1[i]! + b * e2[i]! + height * vh[i]!) as unknown as Vec3;
  return normalize([a[0] * nh[0], a[1] * nh[1], Math.max(0, nh[2])]);
}

/** Smith G1 of the view for the anisotropic GGX surface. */
export function ggxVisibleNormalMaskingCpu(view: Vec3, alpha: Vec2): number {
  const fn = 'ggxVisibleNormalMaskingCpu';
  const v = checkView(fn, view);
  const a = checkAlpha(fn, alpha);
  return (2 * v[2]) / (v[2] + Math.hypot(a[0] * v[0], a[1] * v[1], v[2]));
}

/** Anisotropic GGX D of a normal in the local frame, 0 below the surface (as ggx-microfacet-brdf). */
function distribution(m: Vec3, a: Vec2): number {
  if (m[2] <= 0) return 0;
  const d = (m[0] / a[0]) ** 2 + (m[1] / a[1]) ** 2 + m[2] ** 2;
  return 1 / (Math.PI * a[0] * a[1] * d * d);
}

/** The density, per steradian of normals, with which `ggxSampleVisibleNormalCpu` returns `normal`. */
export function ggxVisibleNormalPdfCpu(view: Vec3, normal: Vec3, alpha: Vec2): number {
  const fn = 'ggxVisibleNormalPdfCpu';
  const v = checkView(fn, view);
  const n = vector(fn, 'normal', normal, 3) as Vec3;
  const a = checkAlpha(fn, alpha);
  const vn = Math.max(0, v[0] * n[0] + v[1] * n[1] + v[2] * n[2]);
  return (ggxVisibleNormalMaskingCpu(v, a) * vn * distribution(n, a)) / v[2];
}

/** The light direction a sampled normal reflects the view into: reflect(-view, normal). */
export function ggxReflectCpu(view: Vec3, normal: Vec3): Vec3 {
  const v = vector('ggxReflectCpu', 'view', view, 3) as Vec3;
  const n = vector('ggxReflectCpu', 'normal', normal, 3) as Vec3;
  const vn = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
  return [2 * vn * n[0] - v[0], 2 * vn * n[1] - v[1], 2 * vn * n[2] - v[2]];
}

/** The density, per steradian of light directions, of `light` = reflect(-view, sampled normal). */
export function ggxReflectionPdfCpu(view: Vec3, light: Vec3, alpha: Vec2): number {
  const fn = 'ggxReflectionPdfCpu';
  const v = checkView(fn, view);
  const l = vector(fn, 'light', light, 3) as Vec3;
  const a = checkAlpha(fn, alpha);
  const sum: Vec3 = [v[0] + l[0], v[1] + l[1], v[2] + l[2]];
  const len = Math.hypot(...sum);
  if (len < 1e-4) return 0;
  const h: Vec3 = [sum[0] / len, sum[1] / len, sum[2] / len];
  // For unit vectors V.H = (1 + V.L) / |V + L| > 0 once V != -L.
  const vh = v[0] * h[0] + v[1] * h[1] + v[2] * h[2];
  return ggxVisibleNormalPdfCpu(v, h, a) / (4 * Math.max(vh, 1e-8));
}

/** A light direction sampled in proportion to the visible normals: reflect(-view, sampled normal). */
export function ggxSampleReflectionCpu(view: Vec3, alpha: Vec2, u: Vec2): Vec3 {
  return ggxReflectCpu(view, ggxSampleVisibleNormalCpu(view, alpha, u));
}
