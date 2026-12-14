import { simplexNoise3, simplexNoise3Gradient } from "../../simplex-noise/simplex-noise.wgsl";
import { SphereTracingOptions, sphereTracingStart, sphereTracingStep } from "../../sphere-tracing/sphere-tracing.wgsl";
import { gardenField, gardenNormal, gardenLight, gardenTrace } from "../garden.wgsl";
import { SkyViewLut, skyViewLutSunLight, skyViewLutAmbient, skyViewLutLuminance } from "../../sky-view-lut/sky-view-lut.wgsl";
import { filmicToneCurvesPbrNeutral } from "../../filmic-tone-curves/filmic-tone-curves.wgsl";
import { oklabMix, oklabSrgbFromLinear } from "../../oklab-color/oklab-color.wgsl";
struct View { size: vec2f, yaw: f32, pitch: f32, zoom: f32, exposure: f32 }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> sky: SkyViewLut;
@group(0) @binding(2) var skyView: texture_2d<f32>;
@group(0) @binding(3) var transmittance: texture_2d<f32>;
@group(0) @binding(4) var skySampler: sampler;

fn pigment(id: i32, p: vec3f, n: vec3f) -> vec3f {
  let fleck = saturate(0.46+0.82*simplexNoise3(p*3.1,1u)+0.44*simplexNoise3(p*29.0,2u));
  switch id {
    case 1: { return vec3f(0.026,0.055,0.067); }
    case 2: { return oklabMix(vec3f(0.04,0.106,0.031),vec3f(0.29,0.39,0.066),fleck); }
    case 3: { return vec3f(0.016,0.23,0.24); }
    case 4: { return vec3f(0.08,0.12,0.135); }
    case 5: { return vec3f(0.19,0.069,0.025); }
    case 6: { return oklabMix(vec3f(0.012,0.089,0.064),vec3f(0.105,0.38,0.095),saturate(0.37*p.y+0.25*fleck)); }
    case 7: { return vec3f(0.9,0.058,0.012); }
    case 8: { return vec3f(0.038,0.026,0.029); }
    case 9: { return vec3f(0.85,0.44,0.11); }
    case 10: { return vec3f(0.66,0.55,0.39)*(0.93+0.08*fleck); }
    case 11: { return vec3f(0.25,0.26,0.25)*(0.87+0.22*fleck+0.12*n.y); }
    default: { return vec3f(0.29,0.47,0.028); }
  }
}
fn shade(p: vec3f, ray: vec3f, light: vec3f, fill: vec3f) -> vec3f {
  let id = i32(gardenField(p).y);
  if (id==13) { return vec3f(2.1,0.97,0.24); }
  var n = gardenNormal(p);
  let sun = sky.sunDirection;
  let visibility = gardenLight(p,n,sun);
  if (id==2 || id==11 || id==10 || id==6) {
    let grain = simplexNoise3Gradient(p*67.0,7u);
    n = normalize(n+grain.xyz*select(0.035,0.105,id==2 || id==6));
  }
  let base = pigment(id,p,n);
  let glossy = id==3 || id==4 || id==1;
  let leaf = id==6 || id==12;
  let facing = saturate(dot(n,-ray));
  let spec = pow(saturate(dot(n,normalize(sun-ray))),select(28.0,96.0,glossy));
  let fresnel = pow(1.0-facing,4.0);
  let bounce = fill*(0.53+0.47*n.y)+vec3f(0.115,0.084,0.061);
  let direct = light*visibility.x;
  var color = base*(bounce*visibility.y*visibility.y+direct*saturate(dot(n,sun)));
  color += direct*spec*select(0.022,0.72,glossy);
  if (leaf) { color += vec3f(0.34,0.49,0.061)*fresnel*visibility.x*0.6; }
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
    let shore = length(p.xz-vec2f(-0.73,0.54));
    let r = length(p.xz-vec2f(-0.42,0.31));
    let wave = 0.038*sin(55.0*r)*exp(-2.7*r)+0.006*sin(37.0*p.z+4.0*sin(5.0*p.x));
    let reflected = reflect(ray,normalize(vec3f(wave,1,wave*1.3)));
    let options = SphereTracingOptions(0.02,3.6,0.006,0.009,1.0,28u);
    var s = sphereTracingStart(options);
    while (!s.done) { s = sphereTracingStep(s,options,gardenField(p+s.t*reflected).x); }
    var reflection = skyViewLutLuminance(sky,skyView,skySampler,reflected)*3.2;
    if (s.hit) {
      let q = p+s.t*reflected;
      reflection = 0.17*pigment(i32(gardenField(q).y),q,n);
    }
    color = mix(color*mix(0.36,1.15,shore),reflection,0.36+fresnel);
    color += vec3f(0.52,0.88,0.78)*smoothstep(0.018,0.033,wave);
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
  let hit = gardenTrace(eye,ray,0.024*scale);
  let light = skyViewLutSunLight(sky,transmittance,skySampler);
  let fill = 3.5*skyViewLutAmbient(sky,skyView,skySampler);
  let floorPoint = eye.xz+ray.xz*((-0.47-eye.y)/min(ray.y,-0.001));
  let shadow = exp(-1.45*max(0.0,length(floorPoint-vec2f(0.23,-0.11))-2.19));
  var color = mix(vec3f(0.54,0.53,0.45),vec3f(0.91,0.82,0.63),saturate(0.5-uv.y*0.25));
  color *= 1.0-0.86*shadow;
  if (hit.hit) { color = shade(eye+hit.t*ray,ray,light,fill); }
  return vec4f(oklabSrgbFromLinear(filmicToneCurvesPbrNeutral(color*view.exposure)),1);
}
