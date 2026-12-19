import { simplexNoise3 } from "../../../simplex-noise/simplex-noise.wgsl";
import { SphereTracingOptions, sphereTracingStart, sphereTracingStep } from "../../../sphere-tracing/sphere-tracing.wgsl";
import { shoreline, gardenField, gardenNormal, gardenLight, gardenTrace } from "../garden.wgsl";
import { SkyViewLut, skyViewLutSunLight, skyViewLutAmbient, skyViewLutLuminance } from "../../../sky-view-lut/sky-view-lut.wgsl";
import { filmicToneCurvesPbrNeutral } from "../../../filmic-tone-curves/filmic-tone-curves.wgsl";
import { oklabMix, oklabSrgbFromLinear } from "../../../oklab-color/oklab-color.wgsl";
struct View { size: vec2f, yaw: f32, pitch: f32, zoom: f32, exposure: f32, season: f32 }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> sky: SkyViewLut;
@group(0) @binding(2) var skyView: texture_2d<f32>;
@group(0) @binding(3) var transmittance: texture_2d<f32>;
@group(0) @binding(4) var skySampler: sampler;

// Each season peaks at an integer; spring wraps across the loop boundary.
fn weights() -> vec4f {
  let d = abs(vec4f(view.season)-vec4f(0,1,2,3));
  return 1.0-smoothstep(vec4f(0),vec4f(1),min(d,4.0-d));
}

fn pigment(id: i32, p: vec3f, n: vec3f) -> vec3f {
  let w = weights();
  let fleck = saturate(0.5+0.64*simplexNoise3(p*2.4,1u)+0.18*simplexNoise3(p*12.0,2u));
  switch id {
    case 1: { return vec3f(0.026,0.055,0.067); }
    case 2: {
      let turf = oklabMix(vec3f(0.064,0.32,0.12),vec3f(0.38,0.65,0.11),0.5+0.46*simplexNoise3(p*1.35,3u));
      let straw = mix(turf,vec3f(0.68,0.33,0.055),w.z*0.82);
      return mix(straw,vec3f(0.78,0.89,1),w.w);
    }
    case 3: { return vec3f(0.016,0.23,0.24); }
    case 4: { return vec3f(0.24,0.59,0.082); }
    case 5: { return vec3f(0.19,0.069,0.025); }
    case 6: {
      let petals = w.x*vec3f(1,0.28,0.46)+w.y*vec3f(0.09,0.51,0.16)
        +w.z*vec3f(1,0.18,0.018)+w.w*vec3f(0.84,0.91,1);
      let tips = w.x*vec3f(1,0.72,0.74)+w.y*vec3f(0.51,0.83,0.08)
        +w.z*vec3f(1,0.66,0.025)+w.w*vec3f(1);
      return mix(petals,tips,smoothstep(0.44,0.9,fleck+0.22*n.y));
    }
    case 7: { return vec3f(0.9,0.058,0.012); }
    case 8: { return vec3f(0.038,0.026,0.029); }
    case 9: { return vec3f(0.85,0.44,0.11); }
    case 10: { return vec3f(0.66,0.55,0.39)*(0.93+0.08*fleck); }
    case 11: { return vec3f(0.25,0.26,0.25)*(0.87+0.22*fleck+0.12*n.y); }
    case 14: { return vec3f(1,0.68,0.14); }
    default: {
      let tip = mix(vec3f(0.54,0.88,0.12),vec3f(1,0.58,0.09),w.z);
      return mix(vec3f(0.014,0.19,0.084),tip,smoothstep(0.11,0.31,p.y));
    }
  }
}
fn shade(p: vec3f, ray: vec3f, light: vec3f, fill: vec3f, growth: f32) -> vec3f {
  let id = i32(gardenField(p,growth).y);
  if (id==13) { return vec3f(2.1,0.97,0.24); }
  let n = gardenNormal(p,growth);
  let sun = sky.sunDirection;
  let visibility = gardenLight(p,n,sun,growth);
  var base = pigment(id,p,n);
  if (id==11 || id==8 || id==10) {
    let snow = smoothstep(0.42,0.79,n.y+0.12*simplexNoise3(p*9.0,4u));
    base = mix(base,vec3f(0.85,0.92,1),weights().w*snow);
  }
  let glossy = id==3 || id==4 || id==1;
  let leaf = id==6 || id==12;
  let facing = saturate(dot(n,-ray));
  let spec = pow(saturate(dot(n,normalize(sun-ray))),select(28.0,96.0,glossy));
  let fresnel = pow(1.0-facing,4.0);
  let bounce = fill*(0.53+0.47*n.y)+vec3f(0.21,0.19,0.23);
  let direct = light*visibility.x;
  var color = base*(bounce*visibility.y*visibility.y+direct*saturate(dot(n,sun)));
  color += direct*spec*select(0.022,0.72,glossy);
  if (leaf) { color += base*fresnel*visibility.x*0.6; }
  if (glossy) {
    let reflected = reflect(ray,n);
    let air = skyViewLutLuminance(sky,skyView,skySampler,vec3f(reflected.x,abs(reflected.y),reflected.z));
    color += air*(0.22+1.7*fresnel);
    if (id==4 || id==1) {
      let strip = smoothstep(0.89,0.98,reflected.y)*smoothstep(-0.2,0.25,-reflected.x+0.15);
      color += visibility.y*vec3f(0.71,0.82,0.88)*(0.36*strip+0.14*fresnel);
    }
  }
  if (id==3) {
    let pond = p.xz-vec2f(-0.73,0.54);
    let depth = -shoreline(pond);
    let offset = pond-vec2f(0.29,-0.14);
    let r = length(offset);
    let time = view.season*6.2831853;
    let ripple = sin(42.0*r-8.0*time)*exp(-2.9*r);
    let swell = sin(18.0*p.z+2.8*sin(5.0*p.x+time)-3.0*time);
    let slope = 0.064*ripple*offset/max(r,0.001)+vec2f(0.01,0.028)*swell;
    let reflected = reflect(ray,normalize(vec3f(slope.x,1,slope.y)));
    let options = SphereTracingOptions(0.02,3.6,0.006,0.009,1.0,28u);
    var s = sphereTracingStart(options);
    while (!s.done) { s = sphereTracingStep(s,options,gardenField(p+s.t*reflected,growth).x); }
    var reflection = skyViewLutLuminance(sky,skyView,skySampler,reflected)*3.2;
    if (s.hit) {
      let q = p+s.t*reflected;
      reflection = 0.4*pigment(i32(gardenField(q,growth).y),q,n);
    }
    let shallows = mix(vec3f(0.018,0.22,0.38),vec3f(0.11,0.82,0.73),exp(-5.2*depth));
    let pool = shallows*(0.5+0.44*visibility.x);
    color = mix(pool,reflection,0.32+0.53*fresnel);
    let rings = smoothstep(0.32,0.48,ripple)*smoothstep(0.04,0.12,r);
    let glint = smoothstep(0.93,1.0,swell)*smoothstep(0.42,0.76,sin(9.0*p.x+time));
    let edge = 1.0-smoothstep(0.005,0.026,depth);
    color += vec3f(0.63,0.98,1)*(0.48*rings+0.23*glint+0.41*edge);
    color = mix(color,vec3f(0.49,0.77,0.94)*(0.65+0.35*visibility.x),weights().w*0.71);
  }
  return color;
}
@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let scale = 5.35/(min(view.size.y,view.size.x*0.66)*view.zoom);
  let uv = (frag.xy-0.5*view.size)*scale;
  let right = vec3f(cos(view.yaw),0,-sin(view.yaw));
  let back = vec3f(-right.z*cos(view.pitch),sin(view.pitch),right.x*cos(view.pitch));
  let eye = vec3f(0,0.52,0)+13.5*back;
  let ray = normalize(-13.5*back+right*uv.x-cross(back,right)*uv.y);
  let growth = dot(weights(),vec4f(0.86,1,0.72,0));
  let hit = gardenTrace(eye,ray,0.024*scale,growth);
  let light = skyViewLutSunLight(sky,transmittance,skySampler);
  let fill = 3.5*skyViewLutAmbient(sky,skyView,skySampler);
  let floorPoint = eye.xz+ray.xz*((-0.47-eye.y)/min(ray.y,-0.001));
  let shadow = exp(-1.45*max(0.0,length(floorPoint-vec2f(0.23,-0.11))-2.19));
  var color = mix(vec3f(0.48,0.59,0.66),vec3f(0.98,0.84,0.71),saturate(0.5-uv.y*0.25));
  color *= 1.0-0.86*shadow;
  if (hit.hit) { color = shade(eye+hit.t*ray,ray,light,fill,growth); }
  return vec4f(oklabSrgbFromLinear(filmicToneCurvesPbrNeutral(color*view.exposure)),1);
}
