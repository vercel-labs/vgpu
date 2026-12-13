// Importance sampling of the GGX distribution of visible normals, and the densities of what it samples.
// The sampler is adapted from listing 1 of E. Heitz, "Sampling the GGX Distribution of Visible Normals",
// JCGT 7(4), 2018, https://jcgt.org/published/0007/04/01/, CC BY-ND 3.0. Pure primitive
// module: functions only, no uniforms, no bindings, no entry points.
//
// Every vector is in the local frame (tangent, bitangent, normal): the surface normal is (0, 0, 1).
// `view` points away from the surface with z > 0; `alpha` = (alpha_x, alpha_y), the GGX widths along the
// tangent and the bitangent, alpha = roughness^2 as in ggx-microfacet-brdf (vec2f(a) for an isotropic
// surface); `u` two uniform numbers in [0, 1).
//
//   Vh = normalize(ax vx, ay vy, vz)                              stretch the view
//   T1 = (-Vh.y, Vh.x, 0) / |Vh.xy|, or (1, 0, 0) when Vh.xy = 0; T2 = Vh x T1
//   r = sqrt(u1), phi = 2 pi u2, t1 = r cos phi, t2 = r sin phi
//   s = (1 + Vh.z) / 2, t2 = (1 - s) sqrt(1 - t1^2) + s t2         warp the disc to the visible half
//   Nh = t1 T1 + t2 T2 + sqrt(max(0, 1 - t1^2 - t2^2)) Vh
//   Ne = normalize(ax Nh.x, ay Nh.y, max(0, Nh.z))                 unstretch
//   G1(v) = 2 vz / (vz + |(ax vx, ay vy, vz)|)
//   pdf(Ne) = G1(V) max(0, V.Ne) D(Ne) / vz                        (per steradian of normals)
//   L = reflect(-V, Ne),  pdf(L) = pdf(Ne) / (4 V.Ne)               (per steradian of light directions)
//
// For a path tracer: L = ggxSampleReflection(V, alpha, u); weight = BRDF(V, L) nl / ggxReflectionPdf(V, L, alpha),
// which for the GGX specular reduces to F(V.H) G2(V, L) / G1(V).
import { ggxAnisotropicDistribution } from "../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";

const GGX_VNDF_PI: f32 = 3.141592653589793;

// A visible normal of the GGX surface seen from `view`, for the uniform numbers `u`. Never below the
// surface, never facing away from the view.
export fn ggxSampleVisibleNormal(view: vec3f, alpha: vec2f, u: vec2f) -> vec3f {
  let vh = normalize(vec3f(alpha * view.xy, view.z));
  let lensq = dot(vh.xy, vh.xy);
  let t1v = select(vec3f(1.0, 0.0, 0.0), vec3f(-vh.y, vh.x, 0.0) * inverseSqrt(lensq), lensq > 0.0);
  let t2v = cross(vh, t1v);
  let r = sqrt(u.x);
  let phi = 2.0 * GGX_VNDF_PI * u.y;
  let t1 = r * cos(phi);
  let s = 0.5 * (1.0 + vh.z);
  let t2 = (1.0 - s) * sqrt(1.0 - t1 * t1) + s * (r * sin(phi));
  let nh = t1 * t1v + t2 * t2v + sqrt(max(0.0, 1.0 - t1 * t1 - t2 * t2)) * vh;
  return normalize(vec3f(alpha * nh.xy, max(0.0, nh.z)));
}

// Smith G1 of the view for the anisotropic GGX surface: the fraction of the microfacets it sees.
export fn ggxVisibleNormalMasking(view: vec3f, alpha: vec2f) -> f32 {
  return 2.0 * view.z / (view.z + length(vec3f(alpha * view.xy, view.z)));
}

// The density, per steradian of normals, with which `ggxSampleVisibleNormal` returns `normal`.
export fn ggxVisibleNormalPdf(view: vec3f, normal: vec3f, alpha: vec2f) -> f32 {
  let vn = max(0.0, dot(view, normal));
  return ggxVisibleNormalMasking(view, alpha) * vn * ggxAnisotropicDistribution(normal, alpha) / view.z;
}

// A light direction sampled in proportion to the visible normals: reflect(-view, sampled normal).
// It may point below the surface (z <= 0): the caller gives such a sample no light.
export fn ggxSampleReflection(view: vec3f, alpha: vec2f, u: vec2f) -> vec3f {
  return reflect(-view, ggxSampleVisibleNormal(view, alpha, u));
}

// The density, per steradian of light directions, with which `ggxSampleReflection` returns `light`.
// 0 when view and light are opposite. (For unit vectors V.H = (1 + V.L) / |V + L| is never negative.)
export fn ggxReflectionPdf(view: vec3f, light: vec3f, alpha: vec2f) -> f32 {
  let sum = view + light;
  let len = length(sum);
  let h = sum / max(len, 1e-4);
  let vh = dot(view, h);
  let pdf = ggxVisibleNormalPdf(view, h, alpha) / (4.0 * max(vh, 1e-8));
  return select(pdf, 0.0, len < 1e-4);
}
