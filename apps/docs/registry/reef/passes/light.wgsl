import { ReefView, reefRay, reefShadowCoord, reefSunAt, reefWater, reefWaves, reefIgn, REEF_SUN, REEF_SURFACE, REEF_EXTINCTION } from "../reef.wgsl";
// Water between the eye and every surface: extinction, open-water light, and sun shafts that the
// reef and the school shadow. Each pixel marches its ray through the shadow map.
@group(0) @binding(0) var<storage,read> view: ReefView;
@group(0) @binding(1) var surfaces: texture_2d<f32>;
@group(0) @binding(2) var shadowMap: texture_depth_2d;
@group(0) @binding(3) var shadowCompare: sampler_comparison;

const STEPS = 44;
const MAX_MARCH = 34.;
// Scattering albedo of the water (scattering over extinction), per channel.
const SCATTER = vec3f(0.05,0.22,0.34);

fn sunVisible(p: vec3f) -> f32 {
  let c = reefShadowCoord(p);
  if (any(c.xy<vec2f(0)) || any(c.xy>vec2f(1)) || c.z>1.) { return 1.; }
  return textureSampleCompareLevel(shadowMap,shadowCompare,c.xy,c.z-0.001);
}
// The waves overhead focus light into moving sheets: the same surface as the caustics, blurred.
fn shaftPattern(p: vec3f) -> f32 {
  let depth = max(REEF_SURFACE-p.y,0.);
  let x = p.xz+REEF_SUN.xz/REEF_SUN.y*depth;
  let w = reefWaves(x*0.22,view.time*0.6);
  let focus = (w.hxx+w.hyy)*0.9;
  return clamp(1.-1.3*focus,0.08,3.);
}
// Henyey-Greenstein, mostly forward: shafts glow when looking towards the sun.
fn phase(c: f32) -> f32 {
  let g = 0.72;
  let back = 0.08*(1.+c*c);
  return mix((1.-g*g)/pow(1.+g*g-2.*g*c,1.5),back,0.25)*0.25;
}
@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let texel = textureLoad(surfaces,vec2i(frag.xy),0);
  let d = reefRay(view,frag.xy);
  // A negative distance would turn extinction into gain; nothing sits behind the eye.
  let dist = max(texel.a,0.);
  let surface = texel.rgb;
  let trans = exp(-REEF_EXTINCTION*dist);
  // Open-water radiance seen along the ray; converge to it with distance.
  let water = reefWater(d,view.light);
  var col = surface*trans+water*(1.-trans);
  // Single scattering of the sun, shadowed. Jitter the start to trade banding for fine noise.
  let march = min(dist,MAX_MARCH);
  let dt = march/f32(STEPS);
  let jitter = reefIgn(frag.xy+vec2f(fract(view.time*7.)*61.,0.));
  var shaft = vec3f(0);
  let ph = phase(dot(d,REEF_SUN));
  for (var i=0; i<STEPS; i++) {
    let s = (f32(i)+jitter)*dt;
    let p = view.eye+d*s;
    let vis = sunVisible(p)*shaftPattern(p);
    shaft += reefSunAt(p,view.light)*exp(-REEF_EXTINCTION*s)*vis;
  }
  col += shaft*dt*ph*SCATTER*REEF_EXTINCTION*2.6;
  return vec4f(col,dist);
}
