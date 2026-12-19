import { sdfOperatorsCapsule, sdfOperatorsRoundedBox, sdfOperatorsTorus, sdfOperatorsCone, sdfOperatorsSphere, sdfOperatorsSmoothUnion, sdfOperatorsRepeat, sdfOperatorsNormalTetra } from "../../sdf-operators/sdf-operators.wgsl";
import { SphereTracingOptions, sphereTracingStart, sphereTracingStep, SphereTracingHit } from "../../sphere-tracing/sphere-tracing.wgsl";
import { SdfSoftShadowsOptions, sdfSoftShadowsStart, sdfSoftShadowsStep, sdfSoftShadowsVisibility, sdfSoftShadowsOcclusionSample } from "../../sdf-soft-shadows/sdf-soft-shadows.wgsl";

// Each pair carries a distance bound and the material of the closer surface.
fn nearer(a: vec2f, b: vec2f) -> vec2f { return select(a,b,b.x<a.x); }
fn drum(p: vec3f, radius: f32, halfHeight: f32, bevel: f32) -> f32 {
  let q = abs(vec2f(length(p.xz),p.y)) - vec2f(radius,halfHeight) + vec2f(bevel);
  return length(max(q,vec2f(0)))+min(max(q.x,q.y),0.0)-bevel;
}

// The crown lobes shrink into the branch tips, exposing the fork in winter.
fn tree(p: vec3f, growth: f32) -> vec2f {
  let fork = vec3f(-0.09,0.85,0);
  let left = vec3f(-0.46,1.34,0.06);
  let right = vec3f(0.44,1.55,0.08);
  let top = vec3f(-0.14,1.89,-0.08);
  let trunk = sdfOperatorsCapsule(p,vec3f(0),fork,0.115);
  let limbs = min(sdfOperatorsCapsule(p,fork,left,0.065),
    min(sdfOperatorsCapsule(p,fork,right,0.063),sdfOperatorsCapsule(p,fork,top,0.072)));
  let twigs = min(sdfOperatorsCapsule(p,left,vec3f(-0.48,1.64,-0.12),0.035),
    min(sdfOperatorsCapsule(p,right,vec3f(0.63,1.64,0.23),0.032),
        sdfOperatorsCapsule(p,vec3f(-0.13,1.61,-0.06),vec3f(0.14,1.84,-0.15),0.036)));
  let wood = min(twigs,sdfOperatorsSmoothUnion(trunk,limbs,0.14));
  let r = 0.135 + 0.42*growth;
  let side = min(length(p-left)-0.88*r,length(p-right)-0.91*r);
  var leaves = sdfOperatorsSmoothUnion(side,length(p-top)-r,0.16);
  // Smaller pillows on the near and far sides of the crown.
  let bud = vec3f(p.xy,abs(p.z)) - vec3f(-0.09,1.53,0.44*growth);
  leaves = sdfOperatorsSmoothUnion(leaves,length(bud)-0.74*r,0.11);
  return nearer(vec2f(wood,5),vec2f(leaves,6));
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

// A staggered patch of tapered leaves. Fold across the root to fan them out.
fn bank(p: vec3f, extent: vec2f, growth: f32) -> vec2f {
  let row = clamp(round(p.z/0.23),-extent.y,extent.y);
  let x = p.x + row*0.08;
  let col = clamp(round(x/0.23),-extent.x,extent.x);
  let seed = sin(col*4.8+row*3.5+p.x*0.7);
  let q = vec3f(x-col*0.23,p.y+0.1*(1.0-growth),p.z-row*0.23+seed*0.035);
  let h = 0.06 + growth*(0.17+0.079*seed);
  let tip = saturate(q.y/h);
  let center = sdfOperatorsCapsule(q,vec3f(0),vec3f(0.028,h,-0.035),0.036);
  let fan = sdfOperatorsCapsule(vec3f(abs(q.x),q.yz),vec3f(0),vec3f(0.093,0.65*h,0.042),0.034);
  let leaves = (min(center,fan)+0.028*tip)*0.85;
  let flower = length(q-vec3f(0.028,h,-0.035))-0.046*growth*smoothstep(0.25,0.8,seed);
  return nearer(vec2f(leaves,12),vec2f(flower,14));
}

export fn shoreline(q: vec2f) -> f32 {
  let bend = q.x+0.14*sin(3.8*q.y+0.5);
  return (length(vec2f(bend,q.y*0.94))-1.01+0.06*sin(5.0*q.x))*0.65;
}

fn pad(p: vec3f, radius: f32) -> f32 {
  return max(drum(p,radius,0.012,0.009),0.4*p.z-abs(p.x));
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

export fn gardenField(p: vec3f, growth: f32) -> vec2f {
  let tray = drum(p+vec3f(0,0.265,0),2.57,0.2,0.105);
  let band = sdfOperatorsTorus(p+vec3f(0,0.14,0),2.56,0.03);
  var result = nearer(vec2f(tray,1),vec2f(band,9));
  let pond = p-vec3f(-0.73,0,0.54);
  let shore = shoreline(pond.xz);
  let lawn = drum(p+vec3f(0,0.10,0),2.49,0.21,0.135);
  let moss = -sdfOperatorsSmoothUnion(-lawn,shore,0.095);
  result = nearer(result,vec2f(moss,2));
  result = nearer(result,vec2f(drum(pond,1.34,0.04,0.01),3));
  if (length(pond.xz)<1.0+result.x) {
    let surface = 0.048-0.06*(1.0-smoothstep(0.0,0.45,growth));
    let pads = min(pad(pond-vec3f(-0.4,surface,0.25),0.04+0.17*growth),
      pad((pond-vec3f(-0.14,surface,0.49)).zyx,0.03+0.11*growth));
    result = nearer(result,vec2f(pads,4));
  }

  // Repeated stepping stones in a gently curving line, clipped inside the tray.
  let path = vec3f(p.x-0.91-0.18*cos(2.1*p.z),p.y-0.074,p.z-0.08);
  let tile = sdfOperatorsRepeat(path,vec3f(16,16,0.44));
  let slab = sdfOperatorsRoundedBox(tile,vec3f(0.324,0.077,0.178),0.065);
  result = nearer(result,vec2f(max(0.75*slab,abs(path.z)-1.97),10));

  let arch = p-vec3f(0.91,0,-0.76);
  if (max(abs(arch.x)-1.1,abs(arch.z)-0.2)<result.x) { result = nearer(result,gate(arch)); }
  let grove = p-vec3f(-1.23,0,-1.19);
  if (max(abs(grove.z)-1.1,abs(grove.x)-1.32)<result.x) {
    result = nearer(result,tree(grove,growth));
    let small = tree((grove-vec3f(0.62,0,-0.34))/0.55,growth);
    result = nearer(result,vec2f(0.55*small.x,small.y));
    let sapling = tree((grove-vec3f(-0.64,0,0.55))/0.54,growth);
    result = nearer(result,vec2f(0.54*sapling.x,sapling.y));
  }
  let rockA = p-vec3f(-0.86,0.32,-0.54);
  let rockB = p-vec3f(1.87,0.19,0.19);
  if (length(rockA)<result.x+1.12) { result = nearer(result,vec2f(rocks(rockA),11)); }
  if (length(rockB)<result.x+0.85) { result = nearer(result,vec2f(0.68*rocks(rockB/0.68),11)); }
  let pebble = stone(p-vec3f(-1.37,0.11,1.51),vec3f(0.32,0.25,0.26));
  result = nearer(result,vec2f(pebble,11));
  // Low ground cover outside the water, in two banks.
  if (p.y<0.48+result.x) {
    let east = bank(p-vec3f(1.64,0.105,0.77),vec2f(1,2),growth);
    let west = bank(p-vec3f(-0.95,0.105,1.80),vec2f(2,0),growth);
    let back = bank(p-vec3f(-0.03,0.105,-0.72),vec2f(1,1),growth);
    result = nearer(result,nearer(back,nearer(east,west)));
  }
  let lamp = p-vec3f(0.08,0,1.69);
  if (length(lamp.xz)<result.x+0.28) { result = nearer(result,lantern(lamp)); }
  return result;
}

export fn gardenTrace(eye: vec3f, ray: vec3f, pixel: f32, growth: f32) -> SphereTracingHit {
  let options = SphereTracingOptions(10.0,17.0,0.0006,pixel,1.15,100u);
  var s = sphereTracingStart(options);
  while (!s.done) { s = sphereTracingStep(s,options,gardenField(eye+s.t*ray,growth).x); }
  return SphereTracingHit(s.t,s.steps,s.hit);
}
export fn gardenNormal(p: vec3f, growth: f32) -> vec3f {
  let e = vec2f(0.002,-0.002);
  return sdfOperatorsNormalTetra(vec4f(gardenField(p+e.xxx,growth).x,gardenField(p+e.xyy,growth).x,
    gardenField(p+e.yxy,growth).x,gardenField(p+e.yyx,growth).x));
}
export fn gardenLight(p: vec3f, n: vec3f, sun: vec3f, growth: f32) -> vec2f {
  let options = SdfSoftShadowsOptions(0.012,4.0,0.095,0.022,32u);
  var s = sdfSoftShadowsStart(options);
  while (!s.done) { s = sdfSoftShadowsStep(s,options,gardenField(p+n*0.009+s.t*sun,growth).x); }
  var ambient = 0.0;
  for (var i=1; i<=4; i++) {
    let h = 0.07*f32(i);
    ambient += sdfSoftShadowsOcclusionSample(gardenField(p+n*h,growth).x,h);
  }
  return vec2f(sdfSoftShadowsVisibility(s),ambient*0.25);
}
