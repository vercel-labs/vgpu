import { Ray, rayAt } from "../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { sobolOwen2d, sobolOwen, sobolOwenBits, sobolOwenPlainBits, sobolOwenHashCombine, sobolOwenGroup } from "../owen-scrambled-sobol/owen-scrambled-sobol.wgsl";
import { pcgHashToUnit } from "../pcg-hash/pcg-hash.wgsl";
import { SahBvhTriangle, SahBvhHit } from "../sah-bvh/types.wgsl";
import { ggxSpecular, ggxAnisotropicSpecular, ggxAlphaFromRoughness, ggxSchlickFresnelRgb } from "../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
import { ggxSampleReflection, ggxReflectionPdf } from "../ggx-vndf-sampling/ggx-vndf-sampling.wgsl";

export struct MisMaterial {
  // Zero selects Lambert diffuse; 0.05 through 1 selects a single-scatter GGX conductor.
  colour: vec3f, roughness: f32,
  // Zero keeps the single lobe above. From 1 to 2 the surface is layered: 1 is
  // matte paint, plastic or lacquer under a clear reflection, 2 is bare metal.
  // Its one normal is a. Marks run along b, and c.x from 0 to 1 is how far they
  // stretch a reflection across them, as grooves and brushed metal do.
  emission: vec3f, layers: f32,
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

// What a surface sends from l to v, times the cosine. The matte part carries the
// surface colour; the glossy part mirrors the light. pdf covers sampling either.
export struct MisLobes { matte: vec3f, glossy: vec3f, pdf: f32 }

fn misMirror(m: MisMaterial) -> vec3f { return mix(vec3f(.04),m.colour,m.layers-1.); }

// Roughness along and across the marks.
export fn misMarks(m: MisMaterial) -> vec2f {
  let a = ggxAlphaFromRoughness(m.roughness);
  let narrow = sqrt(1.-.96*saturate(m.c.x));
  return max(vec2f(a*narrow,min(1.,a/narrow)),vec2f(.0004));
}

// How often to sample the glossy layer, from what the eye can see of each.
export fn misGlossChance(v: vec3f, m: MisMaterial) -> f32 {
  if (m.layers >= 2.) { return 1.; }
  let luma = vec3f(.2126,.7152,.0722);
  let glossy = dot(ggxSchlickFresnelRgb(v.z,misMirror(m)),luma);
  let matte = (1.-glossy)*(2.-m.layers)*dot(m.colour,luma);
  return clamp(glossy/max(glossy+matte,1e-6),.1,.9);
}

// Both layers at once. Light samples then see the sheen on every path instead of
// only on those that happen to pick it.
export fn misLobes(v: vec3f, l: vec3f, m: MisMaterial) -> MisLobes {
  if (m.layers == 0.) {
    let f = misEvaluate(v,l,m.colour,m.roughness);
    let glossy = m.roughness > 0.;
    return MisLobes(select(f.rgb,vec3f(0.),glossy),select(vec3f(0.),f.rgb,glossy),f.w);
  }
  if (l.z <= 0. || v.z <= 0.) { return MisLobes(vec3f(0.),vec3f(0.),0.); }
  let f0 = misMirror(m);
  var mirror = misEvaluate(v,l,f0,m.roughness);
  if (m.c.x > 0.) {
    let marks = misMarks(m);
    mirror = vec4f(ggxAnisotropicSpecular(v,l,marks,f0)*l.z,ggxReflectionPdf(v,l,marks));
  }
  if (m.layers >= 2.) { return MisLobes(vec3f(0.),mirror.rgb,mirror.w); }
  let through = (1.-ggxSchlickFresnelRgb(dot(v,normalize(v+l)),f0))*(2.-m.layers);
  let matte = m.colour*through*(l.z/3.14159265);
  return MisLobes(matte,mirror.rgb,mix(l.z/3.14159265,mirror.w,misGlossChance(v,m)));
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
  return misLightDensity(delta,areaVector,f32(count));
}
// The same density for triangles that are not equally likely: divide by the
// chance of choosing this one.
export fn misLightDensity(delta: vec3f, areaVector: vec3f, inverseProbability: f32) -> f32 {
  let projected = abs(dot(areaVector,normalize(delta))) * inverseProbability;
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
  return misSampleLightDensity(p,t,u,f32(count));
}
export fn misSampleLightDensity(p: vec3f, t: SahBvhTriangle, u: vec2f, inverseProbability: f32) -> MisLightSample {
  let delta = misTrianglePoint(t,u)-p;
  let d = length(delta);
  if (d == 0.) { return MisLightSample(vec3f(0.),0.,0.); }
  return MisLightSample(delta/d,d,misLightDensity(delta,misAreaVector(t),inverseProbability));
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
  // The part of everything past the first surface that arrived through its matte layer.
  matte: vec3f,
  // Off, random numbers come from the seed alone, which should then differ per pixel.
  // On, all pixels share the seed and pixel tells them apart. See misSample.
  together: bool,
  pixel: vec2u,
}

// Independent numbers per pixel bunch up, and averaging neighbours turns each bunch into
// a blotch. So give every pixel the same evenly spread sequence over time, and shift it
// by a fixed step per column and another per row. The steps are fractional parts of
// square roots of primes, which never line up, so any small patch of pixels covers the
// range evenly as well. Whole-number arithmetic wraps around exactly.
const MIS_STEPS = array<vec2u,12>(
  vec2u(0x3c6ef372u,0xa54ff53au), vec2u(0x510e527fu,0x9b05688cu),
  vec2u(0x1f83d9abu,0x5be0cd19u), vec2u(0xcbbb9d5du,0x629a292au), vec2u(0x9159015au,0x152fecd8u),
  vec2u(0x67332667u,0x8eb44a87u), vec2u(0xdb0c2e0du,0x47b5481du), vec2u(0xae5f9156u,0xcf6c85d3u),
  vec2u(0x2f73477du,0x6d1826cau), vec2u(0x8b43d457u,0xe360b596u), vec2u(0x1c456002u,0x6f196331u),
  vec2u(0x6a09e667u,0xbb67ae85u),
);
export fn misSample(index: u32, dimension: u32, seed: u32, pixel: vec2u, together: bool) -> f32 {
  if (!together) { return sobolOwen(index,dimension,seed); }
  let step = MIS_STEPS[dimension % 12u]*(2u*(dimension/12u)+1u);
  let own = sobolOwenPlainBits(index,dimension) ^ sobolOwenHashCombine(seed,dimension);
  return pcgHashToUnit(own+pixel.x*step.x+pixel.y*step.y);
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
    if (!s.together) {
      s.random = sobolOwenGroup(s.index, s.depth * 2u + 1u, s.seed);
    } else {
      // One pair places a light point, see misPathTracerShadeWeighted. The fourth
      // number is only for roulette, which starts at the third scatter.
      let d = s.depth * 8u + 4u;
      s.random.x = misSample(s.index, d, s.seed, s.pixel, true);
      s.random.y = misSample(s.index, d + 1u, s.seed, s.pixel, true);
      if (s.depth >= 2u) { s.random.w = misSample(s.index, d + 3u, s.seed, s.pixel, true); }
    }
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
  return misPathTracerShadeWeighted(state,tri,m,emitter,emission,vec2f(f32(state.options.lights)));
}

// The frame a surface is shaded in. view.z <= 0 means the eye is behind the
// interpolated normal, where nothing is reflected.
export struct MisFrame { origin: vec3f, geometric: vec3f, basis: mat3x3f, view: vec3f }
export fn misFrame(ray: Ray, h: SahBvhHit, tri: SahBvhTriangle, m: MisMaterial) -> MisFrame {
  var normal = m.a;
  if (m.layers == 0.) { normal = normalize((1.-h.u-h.v)*m.a+h.u*m.b+h.v*m.c); }
  let face = normalize(misAreaVector(tri));
  let geometric = faceForward(face,ray.direction,face);
  normal = select(normal,-normal,dot(normal,geometric)<0.);
  var basis = misBasis(normal);
  if (m.layers > 0. && m.c.x > 0.) {
    let along = normalize(m.b-normal*dot(normal,m.b));
    basis = mat3x3f(along,cross(normal,along),normal);
  }
  return MisFrame(rayAt(ray,h.t)+geometric*.0001,geometric,basis,transpose(basis)*(-ray.direction));
}

// Light arriving from one point of an emitter, if the ray to it is clear. A ray
// with tMax zero carries nothing and needs no trace.
export struct MisDirect { ray: Ray, matte: vec3f, glossy: vec3f }
export fn misDirect(f: MisFrame, m: MisMaterial, emitter: SahBvhTriangle, emission: vec3f, uv: vec2f,
                    inverseProbability: f32, onlyLights: bool) -> MisDirect {
  var result: MisDirect;
  let light = misSampleLightDensity(f.origin,emitter,uv,inverseProbability);
  if (light.distance <= .0004 || dot(light.direction,f.geometric) <= 0.) { return result; }
  let value = misLobes(f.view,transpose(f.basis)*light.direction,m);
  if (value.pdf <= 0.) { return result; }
  let scale = emission * (select(misPowerHeuristic(light.pdf,value.pdf),1.,onlyLights) / light.pdf);
  result.matte = value.matte * scale;
  result.glossy = value.glossy * scale;
  result.ray = Ray(f.origin,.0001,light.direction,light.distance-.0002);
  return result;
}

// For emitters that are not equally likely. inverseProbability holds one over the
// expected number of samples on the triangle that was hit (x) and on the one
// offered as light (y).
export fn misPathTracerShadeWeighted(state: MisPathTracerState, tri: SahBvhTriangle, m: MisMaterial,
                                     emitter: SahBvhTriangle, emission: vec3f, inverseProbability: vec2f) -> MisPathTracerState {
  var s = state;
  s.lightId = 0xffffffffu;
  let h = state.hit;
  let opt = s.options;
  let ray = s.ray;
  if (h.id < opt.lights) {
    var w = 1.;
    if (s.depth > 0u && opt.mode != 2u) {
      let lightPdf = misLightDensity(ray.direction*h.t,misAreaVector(tri),inverseProbability.x);
      w = select(misPowerHeuristic(s.lastPdf,lightPdf),0.,opt.mode == 1u);
    }
    s.radiance += s.beta * m.emission * w;
    s.done = true;
    return s;
  }
  let f = misFrame(ray,h,tri,m);
  if (f.view.z <= 0.) { s.done = true; return s; }
  if (state.lightId != 0xffffffffu) {
    let direct = misDirect(f,m,emitter,emission,s.random.yz,inverseProbability.y,opt.mode == 1u);
    if (direct.ray.tMax > 0.) {
      s.direct = s.beta * (direct.matte+direct.glossy);
      s.ray = direct.ray;
      s.shadow = true;
    }
  }
  s.terminate = opt.mode == 1u && s.depth+1u == opt.depth;
  if (!s.terminate) {
    let dim = 8u * (s.depth + 1u);
    let xi = vec2f(misSample(s.index, dim, s.seed, s.pixel, s.together), misSample(s.index, dim + 1u, s.seed, s.pixel, s.together));
    var next: MisBounce;
    var share = vec3f(f32(m.roughness == 0.));
    if (m.layers == 0.) {
      next = misPathTracerBounce(f.view,m.colour,m.roughness,xi);
    } else {
      // Sample one layer, then weigh the direction by the density of both. What the
      // choice leaves of the first number is uniform again.
      let chance = misGlossChance(f.view,m);
      let glossy = xi.x < chance;
      let rest = min(select((xi.x-chance)/max(1.-chance,1e-6),xi.x/chance,glossy),.99999994);
      var l: vec3f;
      if (glossy && m.c.x > 0.) {
        l = ggxSampleReflection(f.view,misMarks(m),vec2f(rest,xi.y));
      } else {
        l = misPathTracerBounce(f.view,m.colour,select(0.,m.roughness,glossy),vec2f(rest,xi.y)).direction;
      }
      let value = misLobes(f.view,l,m);
      let sum = value.matte+value.glossy;
      next = MisBounce(l,value.pdf,sum / max(1e-30,value.pdf));
      share = value.matte / max(sum,vec3f(1e-20));
    }
    if (s.depth == 0u) { s.matte = share; }
    let outgoing = f.basis*next.direction;
    s.lastPdf = next.pdf;
    s.beta *= next.weight;
    if (s.depth >= 2u && opt.roulette) { s.beta = misRoulette(s.beta,s.random.w); }
    s.terminate = dot(outgoing,f.geometric) <= 0. || all(s.beta == vec3f(0.));
    if (!s.terminate) { s.continuation = Ray(f.origin,.0001,normalize(outgoing),1e20); }
  }
  s.depth++;
  if (!s.shadow) {
    s.ray = s.continuation;
    s.done = s.terminate;
  }
  return s;
}

export struct MisCamera {
  eye: vec3f, scale: f32,
  aim: vec3f, depth: u32,
  size: vec2u, lights: u32, mode: u32,
  index: u32, seed: u32, roulette: u32,
}

export fn misCameraRay(camera: MisCamera, pixel: vec2u, seed: u32) -> Ray {
  return misCameraRayAt(camera, vec2f(pixel)+sobolOwen2d(camera.index,seed));
}
// Position is in pixels from the top left; add half to a pixel for its centre.
export fn misCameraRayAt(camera: MisCamera, position: vec2f) -> Ray {
  let size = vec2f(camera.size);
  let xy = (position-.5*size)*(2.*camera.scale/size.y);
  let f = normalize(camera.aim-camera.eye);
  let r = normalize(cross(f,vec3f(0.,1.,0.)));
  let d = normalize(f + xy.x*r - xy.y*cross(r,f));
  return Ray(camera.eye,.0001,d,1e20);
}
