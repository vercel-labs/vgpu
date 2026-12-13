import { sdfOperatorsCapsule, sdfOperatorsRoundedBox, sdfOperatorsTorus, sdfOperatorsCone, sdfOperatorsSphere, sdfOperatorsSmoothUnion, sdfOperatorsRepeat, sdfOperatorsNormalTetra } from "../sdf-operators/sdf-operators.wgsl";
import { SphereTracingOptions, sphereTracingStart, sphereTracingStep, SphereTracingHit } from "../sphere-tracing/sphere-tracing.wgsl";
import { SdfSoftShadowsOptions, sdfSoftShadowsStart, sdfSoftShadowsStep, sdfSoftShadowsVisibility, sdfSoftShadowsOcclusionSample } from "../sdf-soft-shadows/sdf-soft-shadows.wgsl";

// Each pair carries a distance bound and the material of the closer surface.
fn nearer(a: vec2f, b: vec2f) -> vec2f { return select(a,b,b.x<a.x); }
fn drum(p: vec3f, radius: f32, halfHeight: f32, bevel: f32) -> f32 {
  let q = abs(vec2f(length(p.xz),p.y)) - vec2f(radius,halfHeight) + vec2f(bevel);
  return length(max(q,vec2f(0)))+min(max(q.x,q.y),0.0)-bevel;
}

// Tiered cypress: a stem and three overlapping whorls.
fn cypress(p: vec3f) -> vec2f {
  let stem = sdfOperatorsCapsule(p,vec3f(0),vec3f(0,1.45,0),0.072);
  let foliage = min(sdfOperatorsCone(p-vec3f(0,0.38,0),0.54,1.12),
    min(sdfOperatorsCone(p-vec3f(0,0.89,0),0.43,1.02),sdfOperatorsCone(p-vec3f(0,1.35,0),0.32,0.88)));
  return nearer(vec2f(stem,5),vec2f(foliage-0.026,6));
}

// Posts share a local frame. The cap lifts at both ends.
fn gate(p: vec3f) -> vec2f {
  let q = vec3f(abs(p.x)-0.51,p.y,p.z);
  let post = sdfOperatorsCapsule(q,vec3f(0),vec3f(0,1.53,0),0.075);
  let lintel = sdfOperatorsRoundedBox(p-vec3f(0,1.18,0),vec3f(0.77,0.055,0.055),0.012);
  let plaque = sdfOperatorsRoundedBox(p-vec3f(0,1.34,0),vec3f(0.09,0.17,0.036),0.012);
  let timber = sdfOperatorsRoundedBox(p-vec3f(0,1.51,0),vec3f(0.88,0.07,0.115),0.02);
  let cap = sdfOperatorsRoundedBox(p-vec3f(0,1.61+0.12*p.x*p.x,0),vec3f(1,0.05,0.16),0.025)*0.87;
  let foot = drum(q-vec3f(0,0.13,0),0.102,0.17,0.015);
  return nearer(vec2f(min(post,min(timber,lintel)),7),vec2f(min(plaque,min(cap,foot)),8));
}

fn stone(p: vec3f, size: vec3f) -> f32 {
  let q = vec3f(p.x+0.21*p.y,p.y-0.14*p.z,p.z);
  return 0.8*sdfOperatorsRoundedBox(q,size,min(size.y,size.z)*0.74);
}
fn rocks(p: vec3f) -> f32 {
  let a = stone(p,vec3f(0.37,0.53,0.35));
  let b = stone(p-vec3f(0.36,-0.19,0.17),vec3f(0.31,0.29,0.28));
  let c = stone(p-vec3f(-0.32,-0.31,0.2),vec3f(0.23,0.2,0.18));
  return sdfOperatorsSmoothUnion(sdfOperatorsSmoothUnion(a,b,0.08),c,0.06);
}

fn sprout(p: vec3f) -> f32 {
  let q = vec3f(abs(p.x),p.y,abs(p.z));
  let leaf = sdfOperatorsCapsule(q,vec3f(0),vec3f(0.104,0.16,0.065),0.04);
  return min(leaf,sdfOperatorsCone(q,0.086,0.32));
}

fn bank(p: vec3f, extent: vec2f) -> f32 {
  let clipped = clamp(p.xz,-extent,extent);
  let q = sdfOperatorsRepeat(vec3f(clipped.x,0,clipped.y),vec3f(0.35,1,0.35));
  let local = q.xz + (p.xz-clipped);
  return sprout(vec3f(local.x,p.y,local.y));
}

fn lantern(p: vec3f) -> vec2f {
  let pedestal = min(drum(p-vec3f(0,0.12,0),0.15,0.065,0.02),drum(p-vec3f(0,0.28,0),0.069,0.18,0.015));
  let shelf = sdfOperatorsRoundedBox(p-vec3f(0,0.42,0),vec3f(0.16,0.04,0.16),0.019);
  let post = drum(vec3f(abs(p.x)-0.093,p.y-0.53,abs(p.z)-0.093),0.022,0.115,0.005);
  let roof = sdfOperatorsCone(p-vec3f(0,0.625,0),0.225,0.13)-0.014;
  let finial = sdfOperatorsSphere(p-vec3f(0,0.79,0),0.046);
  let paper = sdfOperatorsRoundedBox(p-vec3f(0,0.532,0),vec3f(0.093,0.1,0.093),0.01);
  let stonework = min(min(post,min(shelf,pedestal)),min(roof,finial));
  return nearer(vec2f(stonework,11),vec2f(paper,13));
}

export fn gardenField(p: vec3f) -> vec2f {
  let tray = drum(p+vec3f(0,0.265,0),2.57,0.2,0.105);
  let band = sdfOperatorsTorus(p+vec3f(0,0.14,0),2.56,0.03);
  var result = nearer(vec2f(tray,1),vec2f(band,9));
  let pond = p-vec3f(-0.73,0,0.54);
  let shore = length(pond.xz)-1.05;
  let moss = max(drum(p+vec3f(0,0.1,0),2.49,0.18,0.135),-shore);
  result = nearer(result,vec2f(moss,2));
  result = nearer(result,vec2f(drum(pond,1.06,0.04,0.01),3));
  result = nearer(result,vec2f(sdfOperatorsTorus(pond-vec3f(0,0.045,0),1.06,0.089),4));

  // Repeated stepping stones in a gently curving line, clipped inside the tray.
  let path = vec3f(p.x-0.91-0.18*cos(2.1*p.z),p.y-0.074,p.z-0.08);
  let tile = sdfOperatorsRepeat(path,vec3f(16,16,0.44));
  let slab = sdfOperatorsRoundedBox(tile,vec3f(0.324,0.077,0.178),0.065);
  result = nearer(result,vec2f(max(0.75*slab,abs(path.z)-1.97),10));

  let arch = p-vec3f(0.91,0,-0.76);
  if (max(abs(arch.x)-1.1,abs(arch.z)-0.2)<result.x) { result = nearer(result,gate(arch)); }
  let grove = p-vec3f(-1.23,0,-1.19);
  if (max(abs(grove.z)-0.98,abs(grove.x)-1.24)<result.x) {
    result = nearer(result,cypress(grove));
    let small = cypress((grove-vec3f(0.62,0,-0.34))/0.55);
    result = nearer(result,vec2f(0.55*small.x,small.y));
    let sapling = cypress((grove-vec3f(-0.64,0,0.55))/0.54);
    result = nearer(result,vec2f(0.54*sapling.x,sapling.y));
  }
  let rockA = p-vec3f(-0.86,0.32,-0.54);
  let rockB = p-vec3f(1.87,0.19,0.19);
  if (length(rockA)<result.x+1.12) { result = nearer(result,vec2f(rocks(rockA),11)); }
  if (length(rockB)<result.x+0.85) { result = nearer(result,vec2f(0.68*rocks(rockB/0.68),11)); }
  let pebble = stone(p-vec3f(-1.37,0.11,1.51),vec3f(0.32,0.25,0.26));
  result = nearer(result,vec2f(pebble,11));
  // Low ground cover outside the water, in two banks.
  let east = bank(p-vec3f(1.69,0.07,0.64),vec2f(0.35));
  let west = bank(p-vec3f(-1.14,0.07,1.75),vec2f(0.35,0));
  result = nearer(result,vec2f(min(east,west),12));
  let lamp = p-vec3f(0.08,0,1.69);
  if (length(lamp.xz)<result.x+0.28) { result = nearer(result,lantern(lamp)); }
  return result;
}

export fn gardenTrace(eye: vec3f, ray: vec3f, pixel: f32) -> SphereTracingHit {
  let options = SphereTracingOptions(10.0,17.0,0.0006,pixel,1.15,100u);
  var s = sphereTracingStart(options);
  while (!s.done) { s = sphereTracingStep(s,options,gardenField(eye+s.t*ray).x); }
  return SphereTracingHit(s.t,s.steps,s.hit);
}
export fn gardenNormal(p: vec3f) -> vec3f {
  let e = vec2f(0.002,-0.002);
  return sdfOperatorsNormalTetra(vec4f(gardenField(p+e.xxx).x,gardenField(p+e.xyy).x,
    gardenField(p+e.yxy).x,gardenField(p+e.yyx).x));
}
export fn gardenLight(p: vec3f, n: vec3f, sun: vec3f) -> vec2f {
  let options = SdfSoftShadowsOptions(0.012,4.0,0.095,0.022,32u);
  var s = sdfSoftShadowsStart(options);
  while (!s.done) { s = sdfSoftShadowsStep(s,options,gardenField(p+n*0.009+s.t*sun).x); }
  var ambient = 0.0;
  for (var i=1; i<=4; i++) {
    let h = 0.07*f32(i);
    ambient += sdfSoftShadowsOcclusionSample(gardenField(p+n*h).x,h);
  }
  return vec2f(sdfSoftShadowsVisibility(s),ambient*0.25);
}
