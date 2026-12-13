import { Ray, rayAt } from "../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { sobolOwen2d, sobolOwen4d, sobolOwenHashCombine } from "../owen-scrambled-sobol/owen-scrambled-sobol.wgsl";
import { SahBvhTriangle, SahBvhHit } from "../sah-bvh/types.wgsl";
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

// Mode 0 combines both proposals, 1 samples lights, 2 samples the BSDF.
export struct MisPathTracerOptions { depth: u32, lights: u32, mode: u32, roulette: bool }

// Answer the initial ray with a closest hit. After shading, a shadow
// query temporarily borrows the ray slot until Step restores the continuation.
export struct MisPathTracerState {
  ray: Ray,
  shadow: bool,
  done: bool,
  lightId: u32,
  radiance: vec3f,
  depth: u32,
  beta: vec3f,
  lastPdf: f32,
  options: MisPathTracerOptions,
  seed: u32,
  index: u32,
  hit: SahBvhHit,
  random: vec4f,
  continuation: Ray,
  direct: vec3f,
  terminate: bool,
}

export fn misPathTracerStart(primary: Ray, seed: u32, index: u32, options: MisPathTracerOptions) -> MisPathTracerState {
  var s: MisPathTracerState;
  s.ray = primary;
  s.seed = seed;
  s.index = index;
  s.options = options;
  s.lightId = 0xffffffffu;
  s.beta = vec3f(1.);
  return s;
}

// Answer the requested closest or any-hit ray. A miss never indexes storage.
export fn misPathTracerStep(state: MisPathTracerState, hit: SahBvhHit) -> MisPathTracerState {
  var s = state;
  if (s.shadow) {
    if (hit.id == 0xffffffffu) { s.radiance += s.direct; }
    s.shadow = false;
    s.ray = s.continuation;
    s.done = s.terminate;
    return s;
  }
  if (hit.id == 0xffffffffu || (s.depth == s.options.depth && hit.id >= s.options.lights)) {
    s.done = true;
    return s;
  }
  s.hit = hit;
  if (hit.id >= s.options.lights) {
    let key = sobolOwenHashCombine(s.seed,s.depth*2u+1u);
    s.random = sobolOwen4d(s.index,key);
    if (s.options.lights > 0u && s.options.mode != 2u) {
      s.lightId = misLightIndex(s.options.lights,s.random.x);
    }
  }
  return s;
}

// Answer the surface request. The last two arguments are ignored without a
// light request. Visibility must resolve even if roulette kills the next bounce.
export fn misPathTracerShade(state: MisPathTracerState, tri: SahBvhTriangle, m: MisMaterial,
                            emitter: SahBvhTriangle, emission: vec3f) -> MisPathTracerState {
  var s = state;
  s.lightId = 0xffffffffu;
  let h = state.hit;
  let opt = s.options;
  let ray = s.ray;
  if (h.id < opt.lights) {
    var w = 1.;
    if (s.depth > 0u && opt.mode != 2u) {
      let lightPdf = misLightPdf(ray.direction*h.t,misAreaVector(tri),opt.lights);
      w = select(misPowerHeuristic(s.lastPdf,lightPdf),0.,opt.mode == 1u);
    }
    s.radiance += s.beta * m.emission * w;
    s.done = true;
    return s;
  }
  let point = rayAt(ray,h.t);
  let normal = normalize((1.-h.u-h.v)*m.a+h.u*m.b+h.v*m.c);
  let face = normalize(misAreaVector(tri));
  let geometric = faceForward(face,ray.direction,face);
  let n = select(normal,-normal,dot(normal,geometric)<0.);
  let frame = misBasis(n);
  let v = transpose(frame)*(-ray.direction);
  if (v.z <= 0.) { s.done = true; return s; }
  let p = point + geometric*.0001;
  if (state.lightId != 0xffffffffu) {
    let light = misSampleLight(p,emitter,s.random.yz,opt.lights);
    if (light.distance > .0004 && dot(light.direction,geometric) > 0.) {
      let f = misEvaluate(v,transpose(frame)*light.direction,m.colour,m.roughness);
      if (f.w > 0.) {
        let w = select(misPowerHeuristic(light.pdf,f.w),1.,opt.mode == 1u);
        s.direct = s.beta * (f.rgb * emission * (w / light.pdf));
        s.ray = Ray(p,.0001,light.direction,light.distance-.0002);
        s.shadow = true;
      }
    }
  }
  s.terminate = opt.mode == 1u && s.depth+1u == opt.depth;
  if (!s.terminate) {
    let xi = sobolOwen2d(s.index,sobolOwenHashCombine(s.seed,s.depth*2u+2u));
    let next = misPathTracerBounce(v,m.colour,m.roughness,xi);
    let outgoing = frame*next.direction;
    s.lastPdf = next.pdf;
    s.beta *= next.weight;
    if (s.depth >= 2u && opt.roulette) { s.beta = misRoulette(s.beta,s.random.w); }
    s.terminate = dot(outgoing,geometric) <= 0. || all(s.beta == vec3f(0.));
    if (!s.terminate) { s.continuation = Ray(p,.0001,normalize(outgoing),1e20); }
  }
  s.depth++;
  if (!s.shadow) {
    s.ray = s.continuation;
    s.done = s.terminate;
  }
  return s;
}
