// The terms of a GGX microfacet BRDF. Pure primitive module: functions only, no uniforms, no bindings,
// no entry points.
//
// Conventions: unit vectors (normalise after interpolation); `view` and `light` point away from the
// surface; H = normalize(V + L); nv, nl, nh, vh, lh are dot products. `alpha` is the GGX width,
// alpha = roughness^2 (Burley 2012) for a perceptual roughness in 0..1 (`ggxAlphaFromRoughness`). Every
// function takes alpha except `ggxBurleyDiffuse`, which takes the perceptual roughness as Burley does.
// Keep alpha above about 0.002: below it D overflows f32 at the peak. Local (tangent-space) vectors
// are (tangent, bitangent, normal).
//
//   D(h)      = alpha^2 / (pi ((1 - nh^2) + nh^2 alpha^2)^2), 0 when N.H <= 0       (Walter et al. 2007)
//   Vis       = G2 / (4 nl nv) = 0.5 / (nl sqrt(nv^2 (1 - a^2) + a^2) + nv sqrt(nl^2 (1 - a^2) + a^2))
//                                                     (height-correlated Smith, Heitz 2014)
//   G1(v)     = 2 nv / (nv + sqrt(a^2 + (1 - a^2) nv^2))                         (Heitz 2014)
//   F(c)      = f0 + (1 - f0) (1 - sat(c))^5                                   (Schlick 1994)
//   diffuse   = (1 / pi) (1 + (F90 - 1)(1 - nl)^5)(1 + (F90 - 1)(1 - nv)^5), F90 = 0.5 + 2 r lh^2  (Burley 2012)
//   specular  = D Vis F(vh), nv = max(N.V, 1e-4); 0 when N.L <= 0 or V = -L
//   D_aniso   = 1 / (pi ax ay ((hx/ax)^2 + (hy/ay)^2 + hz^2)^2), 0 when hz <= 0
//   Vis_aniso = 0.5 / (lz sqrt((ax vx)^2 + (ay vy)^2 + vz^2) + vz sqrt((ax lx)^2 + (ay ly)^2 + lz^2))
//   specular_aniso = D_aniso Vis_aniso F(vh), vz = max(vz, 1e-4); 0 when lz <= 0 or V = -L
//
// A BRDF times nl times the light gives the reflected radiance:
//   radiance = (albedo * ggxBurleyDiffuse(...) + ggxSpecular(...)) * nl * lightColor

const GGX_PI: f32 = 3.141592653589793;

// The GGX alpha of a perceptual roughness (Burley 2012).
export fn ggxAlphaFromRoughness(roughness: f32) -> f32 {
  return roughness * roughness;
}

// GGX normal distribution D of the microfacet normal `halfVector` around `normal`.
// 1 - nh^2 is taken as |N x H|^2, which keeps its precision in f32 at the peak where 1 - nh^2 cancels.
// A half vector at or below the surface (N.H <= 0) gives 0, as in the paper (its positive
// characteristic function).
export fn ggxDistribution(normal: vec3f, halfVector: vec3f, alpha: f32) -> f32 {
  let a2 = alpha * alpha;
  let ndh = dot(normal, halfVector);
  let nh = saturate(ndh);
  let c = cross(normal, halfVector);
  let oneMinusNh2 = select(1.0, dot(c, c), ndh > 0.0);
  let d0 = oneMinusNh2 + nh * nh * a2;
  return select(0.0, a2 / (GGX_PI * d0 * d0), ndh > 0.0);
}

// Height-correlated Smith visibility G2 / (4 nl nv). Pass nv clamped above 0 (as `ggxSpecular` does).
export fn ggxVisibility(nv: f32, nl: f32, alpha: f32) -> f32 {
  let a2 = alpha * alpha;
  return 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2));
}

// Smith masking G1 of one direction at cosine `nv` (the visible fraction of the microfacets).
export fn ggxSmithG1(nv: f32, alpha: f32) -> f32 {
  let a2 = alpha * alpha;
  return 2.0 * nv / (nv + sqrt(a2 + (1.0 - a2) * nv * nv));
}

// Schlick's Fresnel for one reflectance at normal incidence; the cosine is clamped to 0..1.
export fn ggxSchlickFresnel(cosTheta: f32, f0: f32) -> f32 {
  let x = 1.0 - saturate(cosTheta);
  let x2 = x * x;
  return f0 + (1.0 - f0) * (x2 * x2 * x);
}

// Schlick's Fresnel for a colour f0 (a metal's reflectance).
export fn ggxSchlickFresnelRgb(cosTheta: f32, f0: vec3f) -> vec3f {
  let x = 1.0 - saturate(cosTheta);
  let x2 = x * x;
  return f0 + (1.0 - f0) * (x2 * x2 * x);
}

// Burley's diffuse factor: multiply by the albedo. `roughness` is perceptual, not alpha.
export fn ggxBurleyDiffuse(nv: f32, nl: f32, lh: f32, roughness: f32) -> f32 {
  let f90 = 0.5 + 2.0 * roughness * lh * lh;
  let l = 1.0 - saturate(nl);
  let v = 1.0 - saturate(nv);
  let lightScatter = 1.0 + (f90 - 1.0) * (l * l * l * l * l);
  let viewScatter = 1.0 + (f90 - 1.0) * (v * v * v * v * v);
  return lightScatter * viewScatter / GGX_PI;
}

// The specular BRDF D Vis F(vh) for a colour f0: multiply by nl and the light. 0 when the light is
// below the surface (N.L <= 0) or straight behind the view (V = -L).
export fn ggxSpecular(normal: vec3f, view: vec3f, light: vec3f, alpha: f32, f0: vec3f) -> vec3f {
  let sum = view + light;
  let sum2 = dot(sum, sum);
  let h = sum * inverseSqrt(max(sum2, 1e-8));
  let ndl = dot(normal, light);
  let nv = max(dot(normal, view), 1e-4);
  let nl = saturate(ndl);
  let scale = ggxDistribution(normal, h, alpha) * ggxVisibility(nv, nl, alpha);
  let specular = scale * ggxSchlickFresnelRgb(dot(view, h), f0);
  return select(specular, vec3f(0.0), ndl <= 0.0 || sum2 < 1e-8);
}

// Anisotropic GGX D for a microfacet normal in the local frame; alpha = (along tangent, along bitangent).
export fn ggxAnisotropicDistribution(halfLocal: vec3f, alpha: vec2f) -> f32 {
  let s = halfLocal / vec3f(alpha, 1.0);
  let d = dot(s, s);
  return select(0.0, 1.0 / (GGX_PI * alpha.x * alpha.y * d * d), halfLocal.z > 0.0);
}

// Anisotropic height-correlated Smith visibility, view and light in the local frame, both with z > 0
// (clamp z above 0 first, as `ggxSpecular` does with nv: at z = 0 for both it divides by zero).
export fn ggxAnisotropicVisibility(viewLocal: vec3f, lightLocal: vec3f, alpha: vec2f) -> f32 {
  let lambdaV = length(vec3f(alpha * viewLocal.xy, viewLocal.z));
  let lambdaL = length(vec3f(alpha * lightLocal.xy, lightLocal.z));
  return 0.5 / (lightLocal.z * lambdaV + viewLocal.z * lambdaL);
}

// The anisotropic specular BRDF D Vis F(vh) for a colour f0, view and light in the local frame
// (tangent, bitangent, normal): multiply by light.z and the light. 0 when the light is below the
// surface (z <= 0) or straight behind the view; view.z is clamped to 1e-4 like nv in `ggxSpecular`.
export fn ggxAnisotropicSpecular(viewLocal: vec3f, lightLocal: vec3f, alpha: vec2f, f0: vec3f) -> vec3f {
  let sum = viewLocal + lightLocal;
  let sum2 = dot(sum, sum);
  let h = sum * inverseSqrt(max(sum2, 1e-8));
  let v = vec3f(viewLocal.xy, max(viewLocal.z, 1e-4));
  let l = vec3f(lightLocal.xy, max(lightLocal.z, 0.0));
  let scale = ggxAnisotropicDistribution(h, alpha) * ggxAnisotropicVisibility(v, l, alpha);
  let specular = scale * ggxSchlickFresnelRgb(dot(viewLocal, h), f0);
  return select(specular, vec3f(0.0), lightLocal.z <= 0.0 || sum2 < 1e-8);
}
