/**
 * Importance sampling of the GGX visible normals on the CPU: the TypeScript twins of
 * `ggx-vndf-sampling.wgsl`, written from the contract, not from the shader. Doubles. The sampler is
 * adapted from listing 1 of E. Heitz, "Sampling the GGX Distribution of Visible Normals", JCGT 7(4),
 * 2018, https://jcgt.org/published/0007/04/01/, CC BY-ND 3.0.
 *
 * Every vector is in the local frame (tangent, bitangent, normal): the surface normal is (0, 0, 1).
 * `view` points away from the surface with z > 0; `alpha` = (alpha_x, alpha_y), the GGX widths along
 * the tangent and the bitangent (alpha = roughness^2, as in ggx-microfacet-brdf); `u` two uniform
 * numbers in [0, 1).
 *
 *   Vh = normalize(ax vx, ay vy, vz)                              stretch the view
 *   T1 = (-Vh.y, Vh.x, 0) / |Vh.xy|, or (1, 0, 0) when Vh.xy = 0; T2 = Vh x T1
 *   r = sqrt(u1), phi = 2 pi u2, t1 = r cos phi, t2 = r sin phi
 *   s = (1 + Vh.z) / 2, t2 = (1 - s) sqrt(1 - t1^2) + s t2         warp the disc to the visible half
 *   Nh = t1 T1 + t2 T2 + sqrt(max(0, 1 - t1^2 - t2^2)) Vh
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
  const lensq = vh[0] * vh[0] + vh[1] * vh[1];
  const t1v: Vec3 = lensq > 0 ? [-vh[1] / Math.sqrt(lensq), vh[0] / Math.sqrt(lensq), 0] : [1, 0, 0];
  const t2v: Vec3 = [vh[1] * t1v[2] - vh[2] * t1v[1], vh[2] * t1v[0] - vh[0] * t1v[2], vh[0] * t1v[1] - vh[1] * t1v[0]];
  const r = Math.sqrt(uu[0]!);
  const phi = 2 * Math.PI * uu[1]!;
  const t1 = r * Math.cos(phi);
  let t2 = r * Math.sin(phi);
  const s = 0.5 * (1 + vh[2]);
  t2 = (1 - s) * Math.sqrt(1 - t1 * t1) + s * t2;
  const z = Math.sqrt(Math.max(0, 1 - t1 * t1 - t2 * t2));
  const nh: Vec3 = [t1 * t1v[0] + t2 * t2v[0] + z * vh[0], t1 * t1v[1] + t2 * t2v[1] + z * vh[1], t1 * t1v[2] + t2 * t2v[2] + z * vh[2]];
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
