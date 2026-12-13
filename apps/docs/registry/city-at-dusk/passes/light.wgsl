import { View } from "../city.wgsl";
import { SkyViewLut, skyViewLutLuminance, skyViewLutSunDisc } from "../../sky-view-lut/sky-view-lut.wgsl";
import { AerialPerspectiveVolume, aerialPerspectiveVolumeSample, aerialPerspectiveVolumeApply } from "../../aerial-perspective-volume/aerial-perspective-volume.wgsl";
import { parallelSplitShadowSelect, parallelSplitShadowBlend } from "../../parallel-split-shadow-maps/parallel-split-shadow-maps.wgsl";
import { varianceShadow } from "../../variance-shadow-maps/variance-shadow-maps.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> sky: SkyViewLut;
@group(0) @binding(2) var skyView: texture_2d<f32>;
@group(0) @binding(3) var trans: texture_2d<f32>;
@group(0) @binding(4) var linearClamp: sampler;
@group(0) @binding(5) var<uniform> air: AerialPerspectiveVolume;
@group(0) @binding(6) var scatter: texture_3d<f32>;
@group(0) @binding(7) var extinction: texture_3d<f32>;
@group(0) @binding(8) var depths: texture_2d<f32>;
@group(0) @binding(9) var surfaces: texture_2d<f32>;
@group(0) @binding(10) var ao: texture_2d<f32>;
@group(0) @binding(11) var localMap: texture_2d<f32>;
@group(0) @binding(12) var farMap: texture_2d<f32>;
struct Shadows { local: mat4x4f, distant: mat4x4f, ends: vec4f }
@group(0) @binding(13) var<uniform> maps: Shadows;

fn visibility(map: texture_2d<f32>, clip: vec4f) -> f32 {
  let uv = clip.xy*vec2f(0.5,-0.5)+0.5;
  if (any(uv!=saturate(uv))) { return 1.0; }
  let coord = vec2i(uv*vec2f(textureDimensions(map)));
  return varianceShadow(textureLoad(map,coord,0).xy,clip.z-0.0008,0.0000002,0.38);
}
fn hash(p: vec2f) -> f32 {
  var v = fract(vec3f(p.xyx)*vec3f(0.131,0.079,0.143));
  v += dot(v,v.yzx+19.91);
  return fract((v.x+v.y)*v.z);
}
fn facade(world: vec3f, normal: vec3f, seed: f32, ray: vec3f, depth: f32, occlusion: f32) -> vec3f {
  let s = parallelSplitShadowSelect(depth,1.0,maps.ends,2u);
  let point = vec4f(world+normal*0.42,1);
  let far = visibility(farMap,maps.distant*point);
  let shadow = select(parallelSplitShadowBlend(s,visibility(localMap,maps.local*point),far),far,s.index==1u);
  let sun = vec3f(1.0,0.39,0.13)*shadow*max(0.0,dot(normal,sky.sunDirection));
  let tint = mix(vec3f(0.024,0.042,0.089),vec3f(0.093,0.083,0.122),seed);
  let fill = tint*occlusion*(0.26+0.39*normal.y+0.15*normal.x+0.002*min(world.y,130.0));
  if (world.y<0.2) {
    let line = abs(abs(world.x)-13.0);
    let lanes = step(0.92,fract(world.z*0.05+floor(world.x/4.0)*0.67))*step(abs(world.x),12.0)*step(0.7,fract(world.x/4.0));
    return fill*0.29+sun*1.2+vec3f(1,0.17,0.04)*(0.4*exp(-line)+lanes*2.0);
  }
  if (abs(normal.y)>0.8) { return fill+sun*1.4; }
  // Neighbouring rooms share a floor schedule; blinds, mullions and reflected
  // sunset vary independently, with distance fading below a pixel per pane.
  let u = select(world.x,world.z,abs(normal.x)>0.5);
  let grid = vec2f(u/(1.65+seed),world.y/3.55)+seed*97.0;
  let cell = floor(grid);
  let room = hash(cell);
  let suite = hash(floor(cell/vec2f(4,1)));
  let f = fract(grid);
  let pane = step(0.09,f.x)*step(f.x,0.91)*step(0.15,f.y)*step(f.y,0.87-room*0.18);
  let lit = step(0.82,0.57*suite+0.32*room+0.21*seed);
  let warm = mix(vec3f(0.26,0.59,0.84),vec3f(1,0.47,0.16),step(0.24,hash(cell.yy)));
  let reflectSun = pow(max(0.0,dot(reflect(ray,normal),sky.sunDirection)),36.0);
  let glass = vec3f(1,0.35,0.12)*reflectSun*0.36 + vec3f(0.015,0.026,0.049)*(0.4+suite);
  let light = warm*lit*(0.26+room*1.8);
  let detail = mix(fill+sun*0.68,fill*0.55+sun*0.25+glass+light,pane);
  return mix(detail,fill+sun*0.52+glass*0.38+vec3f(0.017,0.009,0.006),smoothstep(330.0,1100.0,depth));
}
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let uv = p.xy/view.size;
  let xy = (p.xy-view.size*0.5)/view.focal;
  let dir = view.forward+view.right*xy.x-view.up*xy.y;
  let ray = normalize(dir);
  let z = textureLoad(depths,vec2i(p.xy),0).r;
  let angle = length(ray-sky.sunDirection);
  let haze = vec3f(1.0,0.31,0.09)*exp(-angle*7.5);
  let lookout = normalize(vec3f(ray.x,max(ray.y,0.002),ray.z));
  let atmosphere = skyViewLutLuminance(sky,skyView,linearClamp,lookout);
  let skyColor = atmosphere*vec3f(5.6,3.6,4.2)+haze+vec3f(0.08,0.075,0.17);
  if (z<=0.0) {
    let disc = skyViewLutSunDisc(sky,trans,linearClamp,ray);
    return vec4f(skyColor+min(disc,vec3f(14,7,2)),1);
  }
  let surface = textureLoad(surfaces,vec2i(p.xy),0);
  let ambient = textureLoad(ao,vec2i(p.xy),0).r;
  let base = facade(view.eye+dir*z,surface.xyz,surface.w,ray,z,ambient);
  let medium = aerialPerspectiveVolumeSample(air,scatter,extinction,linearClamp,uv,length(dir)*z);
  let color = aerialPerspectiveVolumeApply(base,medium);
  return vec4f(mix(color,skyColor,1.0-exp(-0.0011*z*smoothstep(0.0,1000.0,z))),1);
}
