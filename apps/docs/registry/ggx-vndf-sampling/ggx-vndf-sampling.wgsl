// Importance sampling of the GGX distribution of visible normals, and the densities of what it samples.
// The method is that of E. Heitz, "Sampling the GGX Distribution of Visible Normals", JCGT 7(4), 2018,
// https://jcgt.org/published/0007/04/01/; the sampler below is written from its geometry. Pure primitive
// module: functions only, no uniforms, no bindings, no entry points.
//
// Seen from the stretched view Vh, a unit hemisphere shows half of a unit disc above its rim and, below
// it, its base squeezed by Vh.z. In the plane across the view, the line at abscissa a therefore crosses
// what is visible from -Vh.z c to c, with c = sqrt(1 - a^2). A point spread evenly over that shape,
// pushed back onto the hemisphere, is a visible normal.
//
// Every vector is in the local frame (tangent, bitangent, normal): the surface normal is (0, 0, 1).
// `view` points away from the surface with z > 0; `alpha` = (alpha_x, alpha_y), the GGX widths along the
// tangent and the bitangent, alpha = roughness^2 as in ggx-microfacet-brdf (vec2f(a) for an isotropic
// surface); `u` two uniform numbers in [0, 1).
//
//   Vh = normalize(ax vx, ay vy, vz)                              stretch: the surface becomes a unit hemisphere
//   l = |Vh.xy|; E1 = (-Vh.y, Vh.x, 0) / l, E2 = (-Vh.z Vh.xy / l, l); E1 = x, E2 = y when l = 0
//   (a, y) = sqrt(u1) (cos 2 pi u2, sin 2 pi u2), c = sqrt(1 - a^2)   a point of the unit disc and its half chord
//   b = ((1 + Vh.z) y + (1 - Vh.z) c) / 2                          the chord from -Vh.z c to c: what the view sees
//   Nh = a E1 + b E2 + sqrt(max(0, 1 - a^2 - b^2)) Vh              back onto the hemisphere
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
  // Two axes across the stretched view: e1 level with the surface, e2 the one that climbs.
  let l = length(vh.xy);
  var e1 = vec3f(1.0, 0.0, 0.0);
  var e2 = vec3f(0.0, 1.0, 0.0);
  if (l > 0.0) {
    e1 = vec3f(-vh.y, vh.x, 0.0) / l;
    e2 = vec3f(-vh.z * vh.xy / l, l);
  }
  // A point of the unit disc, then its second coordinate moved onto the visible part of its chord.
  let angle = 2.0 * GGX_VNDF_PI * u.y;
  let disc = sqrt(u.x) * vec2f(cos(angle), sin(angle));
  let chord = sqrt(1.0 - disc.x * disc.x);
  let b = 0.5 * ((1.0 + vh.z) * disc.y + (1.0 - vh.z) * chord);
  let height = sqrt(max(0.0, 1.0 - disc.x * disc.x - b * b));
  let nh = disc.x * e1 + b * e2 + height * vh;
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
