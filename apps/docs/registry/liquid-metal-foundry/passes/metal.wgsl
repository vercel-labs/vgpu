import { foundryCasting } from "../foundry.wgsl";
import { sdfOperatorsNormalTetra, sdfOperatorsSmoothUnion, sdfOperatorsSphere } from "../../sdf-operators/sdf-operators.wgsl";
import { SphereTracingOptions, sphereTracingStart, sphereTracingStep } from "../../sphere-tracing/sphere-tracing.wgsl";

import { splitSumDfgUv, splitSumLevel, splitSumSpecular } from "../../split-sum-ibl/split-sum-ibl.wgsl";
import { shEquirectUv } from "../../sh-irradiance/sh-irradiance.wgsl";
import { simplexNoise3, simplexNoise3Gradient } from "../../simplex-noise/simplex-noise.wgsl";

struct View {
  size: vec2f, phase: f32, core: f32, open: f32, braid: f32, melt: f32,
  heat: f32, turn: f32, roll: f32, yaw: f32, pitch: f32, levels: u32, drops: array<vec4f,8>,
}
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var prefiltered: texture_2d<f32>;
@group(0) @binding(2) var dfg: texture_2d<f32>;
@group(0) @binding(3) var envSampler: sampler;
@group(0) @binding(4) var dfgSampler: sampler;

fn spin(a: f32) -> mat2x2f {
  let c = cos(a);
  let s = sin(a);
  return mat2x2f(c,s,-s,c);
}

fn field(p: vec3f) -> f32 {
  var d = 12.0;
  if (view.core>0.0 && view.melt<1.0) {
    let swell = 0.038*(1.0-view.braid)*sin(5.0*p.y+view.phase*6.0)*cos(4.0*p.x+3.0*p.z);
    d = foundryCasting(p,view.open,view.braid,view.melt)+1.01*(1.0-view.core)+swell;
  }
  if (view.drops[0].w>0.0) {
    for (var i=0; i<8; i++) {
      let bead = view.drops[i];
      let drop = sdfOperatorsSphere(p-bead.xyz,bead.w);
      d = sdfOperatorsSmoothUnion(d,drop,min(0.12+0.19*view.core*(1.0-view.melt),bead.w*1.4));
    }
  }
  return d*0.82;
}

fn normal(p: vec3f) -> vec3f {
  let e = vec2f(0.001,-0.001);
  return sdfOperatorsNormalTetra(vec4f(field(p+e.xxx),field(p+e.xyy),field(p+e.yxy),field(p+e.yyx)));
}

fn trace(o: vec3f, d: vec3f, options: SphereTracingOptions) -> f32 {
  var s = sphereTracingStart(options);
  while (!s.done) {
    s = sphereTracingStep(s,options,field(o+s.t*d));
  }
  return select(-1.0,s.t,s.hit);
}

fn studio(direction: vec3f, roughness: f32) -> vec3f {
  let level = splitSumLevel(roughness,view.levels);
  return textureSampleLevel(prefiltered,envSampler,shEquirectUv(direction),level).rgb;
}

// Cooler islands of scale interrupt the orange heat. Keep the pattern in
// casting space so it follows the surface rather than the camera.
fn temperature(p: vec3f) -> f32 {
  let flow = simplexNoise3(p*3.6+vec3f(0,view.phase,0),17u);
  let pits = simplexNoise3(p*11.0+flow,5u)+0.31*simplexNoise3(p*42.0,2u);
  let flake = simplexNoise3(p*63.0+2.0*pits,31u);
  let skin = smoothstep(0.06,0.29,0.5*flow+pits+0.35*flake);
  return saturate(view.heat*(0.77+0.28*flow+0.18*pits-0.14*p.y-0.29*skin));
}

fn furnace(heat: f32) -> vec3f {
  let h = heat*heat;
  return vec3f(7.6*h,1.32*h*h,0.098*h*h*h)*h;
}

// Out-of-focus sweep behind the casting and a pool of light on the bench.
fn workshop(uv: vec2f) -> vec3f {
  let key = uv-vec2f(-1.3,0.7);
  let window = exp(-dot(key*vec2f(0.65,0.43),key));
  let wall = vec3f(0.016,0.019,0.026)+vec3f(0.085,0.103,0.127)*window;
  let light = exp(-0.24*uv.x*uv.x-2.3*(uv.y+1.87)*(uv.y+1.87));
  let shadow = (uv-vec2f(0.12,-1.87))*vec2f(0.91,7.5);
  let occlusion = exp(-dot(shadow,shadow));
  let dust = 0.035*simplexNoise3(vec3f(uv*vec2f(26,96),0),4u);
  let bench = (vec3f(0.032,0.036,0.044)+vec3f(0.115,0.122,0.14)*light)*(1.0+dust-0.83*occlusion);
  let furnaceGlow = vec3f(0.43,0.073,0.012)*view.heat*light;
  return mix(wall,bench+furnaceGlow,1.0-smoothstep(-2.17,-0.98,uv.y));
}

fn photograph(uv: vec2f, basis: mat3x3f, world: mat3x3f) -> vec3f {
  let eye = basis*vec3f(0,0,7);
  let ray = basis*normalize(vec3f(uv,-7));
  let t = trace(eye,ray,SphereTracingOptions(4.4,10.0,0.00036,0.0,1.15,128u));
  if (t<0.0) {
    return workshop(uv*(4.24/(4.24-0.65*view.core*(1.0-view.open))));
  }
  let p = eye+t*ray;
  let geometric = normal(p);
  let heat = temperature(p);
  let solid = view.braid*(1.0-view.melt)*(1.0-smoothstep(0.05,0.75,view.heat));
  let oxide = view.heat*(1.0-smoothstep(0.38,0.84,heat));
  let scale = simplexNoise3Gradient(p*26.0,13u);
  let ripple = simplexNoise3Gradient(p*3.2+vec3f(view.phase,0,0),7u);
  // Drawn striations wrap around the casting, with broken parallel scratches.
  let grain = simplexNoise3Gradient(vec3f(length(p.xy)*93.0,p.z*110.0,p.y*5.0),27u);
  let radial = vec3f(p.xy/max(0.01,length(p.xy)),0);
  let brush = radial*grain.x+vec3f(0,0,grain.y);
  let bump = mix(0.005*ripple.xyz,0.004*brush,solid)+scale.xyz*(0.011*oxide+0.0018*solid);
  let n = normalize(geometric+bump);
  let roughness = clamp(0.054+solid*(0.24+0.036*grain.w)+oxide*0.47+heat*0.14,0.04,0.62);
  let r = reflect(ray,n);
  let bounceRay = reflect(ray,geometric);
  var light = studio(world*r,roughness);
  let origin = p+0.005*geometric;
  let second = trace(origin,bounceRay,SphereTracingOptions(0.006,4.6,0.001,0.0,1.0,50u));
  if (second>0.0) {
    let q = origin+second*bounceRay;
    let reflected = studio(world*reflect(bounceRay,normal(q)),roughness+0.13+0.18*solid);
    let bounce = 0.38*reflected+furnace(temperature(q));
    light = mix(bounce,light,max(0.23*solid,smoothstep(1.3,3.5,second)));
  }
  let nv = clamp(dot(n,-ray),0.0001,1.0);
  let ab = textureSampleLevel(dfg,dfgSampler,splitSumDfgUv(nv,roughness),0.0).rg;
  let steel = mix(vec3f(0.81,0.84,0.87),vec3f(0.55,0.53,0.49),solid);
  let f0 = mix(steel,vec3f(0.095,0.072,0.06),saturate(1.4*oxide+0.58*heat));
  let contact = saturate(field(p+0.29*geometric)/0.235);
  let specular = splitSumSpecular(light,ab,f0)*(0.28+0.72*contact);
  return specular+furnace(heat)*(0.55+0.45*contact);
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let tilt = spin(-view.roll);
  let yaw = spin(view.turn);
  let axis = vec3f(yaw[0].x,0,yaw[0].y);
  let up = vec3f(0,1,0);
  let model = mat3x3f(axis*tilt[0].x+up*tilt[0].y,axis*tilt[1].x+up*tilt[1].y,cross(axis,up));
  // Orbit in screen space, independent of the casting's animated rotation.
  let right = vec3f(cos(view.yaw),0,-sin(view.yaw));
  let back = cross(right,up)*cos(view.pitch)+up*sin(view.pitch);
  let basis = model*mat3x3f(right,cross(back,right),back);
  let zoom = 0.65*view.core*(1.0-view.open);
  let pitch = (4.24-zoom)/min(view.size.x,view.size.y);
  let uv = (frag.xy-view.size*0.5)*vec2f(pitch,-pitch);
  var sum = vec3f(0);
  let offsets = array<vec2f,4>(vec2f(-3,1),vec2f(1,3),vec2f(3,-1),vec2f(-1,-3));
  for (var i=0; i<4; i++) {
    sum += photograph(uv+offsets[i]*(pitch/8.0),basis,transpose(model));
  }
  return vec4f(sum*0.25,1);
}
