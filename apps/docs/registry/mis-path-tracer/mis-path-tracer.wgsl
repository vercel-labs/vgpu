import { SahBvhTriangle } from "../sah-bvh/types.wgsl";
import { ggxSpecular, ggxAlphaFromRoughness } from "../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
import { ggxSampleReflection, ggxReflectionPdf } from "../ggx-vndf-sampling/ggx-vndf-sampling.wgsl";

export struct MisMaterial {
  // Zero selects Lambert diffuse; 0.05 through 1 selects a single-scatter GGX conductor.
  colour: vec3f, roughness: f32,
  emission: vec3f, pad: f32,
  a: vec3f, b: vec3f, c: vec3f,
}
export struct MisBounce { direction: vec3f, pdf: f32, weight: vec3f }

export fn misPowerHeuristic(p: f32, q: f32) -> f32 {
  let scale = max(p,q);
  if (scale == 0.) { return 0.; }
  let v = vec2f(p,q) / scale;
  return v.x * v.x / dot(v,v);
}

// Returns f*cos(theta) in RGB and the corresponding solid-angle density in alpha.
export fn misEvaluate(v: vec3f, l: vec3f, colour: vec3f, roughness: f32) -> vec4f {
  if (l.z <= 0. || v.z <= 0.) { return vec4f(0.); }
  if (roughness == 0.) { return vec4f(colour, 1.) * (l.z / 3.14159265); }
  let a = ggxAlphaFromRoughness(roughness);
  let f = ggxSpecular(vec3f(0.,0.,1.),v,l,a,colour);
  return vec4f(f * l.z, ggxReflectionPdf(v,l,vec2f(a)));
}

export fn misPathTracerBounce(view: vec3f, colour: vec3f, roughness: f32, u: vec2f) -> MisBounce {
  var l: vec3f;
  if (roughness == 0.) {
    let phi = 6.283185307 * u.y;
    l = vec3f(sqrt(u.x) * vec2f(cos(phi),sin(phi)),sqrt(1.-u.x));
  } else {
    l = ggxSampleReflection(view,vec2f(ggxAlphaFromRoughness(roughness)),u);
  }
  let f = misEvaluate(view,l,colour,roughness);
  return MisBounce(l,f.w,f.rgb / max(1e-30,f.w));
}

export fn misLightPdf(delta: vec3f, areaVector: vec3f, count: u32) -> f32 {
  let projected = abs(dot(areaVector,normalize(delta))) * f32(count);
  return dot(delta,delta) / max(1e-20,projected);
}

export fn misRoulette(weight: vec3f, u: f32) -> vec3f {
  let p = clamp(max(weight.r,max(weight.g,weight.b)),.05,.95);
  return select(vec3f(0.),weight / p,u < p);
}

export fn misBasis(n: vec3f) -> mat3x3f {
  let axis = select(vec3f(0.,1.,0.),vec3f(1.,0.,0.),abs(n.y) > .95);
  let t = normalize(cross(axis,n));
  return mat3x3f(t,cross(n,t),n);
}
export fn misAreaVector(t: SahBvhTriangle) -> vec3f { return .5 * cross(t.b-t.a,t.c-t.a); }
export fn misTrianglePoint(t: SahBvhTriangle, u: vec2f) -> vec3f {
  return mix(t.a,mix(t.b,t.c,u.y),sqrt(u.x));
}
export fn misLightIndex(count: u32, u: f32) -> u32 {
  return min(u32(u * f32(count)),count-1u);
}
export struct MisLightSample { direction: vec3f, distance: f32, pdf: f32 }
// Choose one of count > 0 triangles uniformly first; provide its vertices in world space.
export fn misSampleLight(p: vec3f, t: SahBvhTriangle, u: vec2f, count: u32) -> MisLightSample {
  let delta = misTrianglePoint(t,u)-p;
  let d = length(delta);
  if (d == 0.) { return MisLightSample(vec3f(0.),0.,0.); }
  return MisLightSample(delta/d,d,misLightPdf(delta,misAreaVector(t),count));
}
