import { StudioView } from "../studio-turntable.wgsl";
import { ShL2, shIrradiance, shEquirectUv } from "../../../sh-irradiance/sh-irradiance.wgsl";
import { splitSumDfgUv, splitSumLevel, splitSumSpecular } from "../../../split-sum-ibl/split-sum-ibl.wgsl";
import { MultiscatterAverageAlbedo, multiscatterAverageAlbedoAt, multiscatterCompensation } from "../../../multiscatter-energy-compensation/multiscatter-energy-compensation.wgsl";
import { thinFilmFresnel } from "../../../thin-film-iridescence/thin-film-iridescence.wgsl";
import { charlieSheen, charlieSheenBaseScale, charlieSheenTableUv } from "../../../charlie-sheen/charlie-sheen.wgsl";
import { LTC_IDENTITY, ltcInverseMatrix, ltcRectLight, ltcSpecularScale, ltcTableUv } from "../../../ltc-area-lights/ltc-area-lights.wgsl";

@group(0) @binding(0) var<uniform> camera: StudioView;
@group(0) @binding(1) var<storage, read> sh: ShL2;
@group(0) @binding(2) var<uniform> average: MultiscatterAverageAlbedo;
@group(0) @binding(3) var room: texture_2d<f32>;
@group(0) @binding(4) var dfg: texture_2d<f32>;
@group(0) @binding(5) var wrap: sampler;
@group(0) @binding(6) var linearClamp: sampler;
@group(0) @binding(7) var matrixTable: texture_2d<f32>;
@group(0) @binding(8) var amp: texture_2d<f32>;
@group(0) @binding(9) var cloth: texture_2d<f32>;

struct Vertex {
  @builtin(position) clip: vec4f, @location(0) p: vec3f, @location(1) n: vec3f,
  @location(2) @interpolate(flat, either) id: f32, @location(3) local: vec3f,
}
fn rotate(p: vec3f) -> vec3f {
  let c = cos(camera.angle); let s = sin(camera.angle);
  return vec3f(c*p.x+s*p.z,p.y,c*p.z-s*p.x);
}
fn eyeAxis() -> vec3f { return vec3f(0, sin(camera.pitch), cos(camera.pitch)); }
@vertex fn vs_main(@location(0) point: vec3f, @location(1) normal: vec3f, @location(2) part: f32) -> Vertex {
  let p = rotate(point);
  let axis = eyeAxis();
  let q = p - vec3f(0,0.96,0);
  let z = 6.0 - dot(q,axis);
  let xy = vec2f(q.x,dot(q.yz,vec2f(axis.z,-axis.y)));
  return Vertex(vec4f(2.0*camera.focal*xy/camera.size,z-0.1,z),p,rotate(normal),part,point);
}

fn box(n: vec3f,v: vec3f,p: vec3f,inv: mat3x3f,side: f32) -> f32 {
  let centre = select(vec3f(-2.6,2.45,1.6),vec3f(2.0,1.9,-1.5),side>0.0);
  let dx = select(vec3f(0.34,0,0.58),vec3f(0.26,0,0.34),side>0.0);
  return ltcRectLight(n,v,p,inv,centre,dx,vec3f(0,1.55,0),true);
}
fn boxes(n: vec3f,v: vec3f,p: vec3f,inv: mat3x3f) -> vec3f {
  return vec3f(8.0,7.4,6.8)*box(n,v,p,inv,-1.0)+vec3f(12,8,4)*box(n,v,p,inv,1.0);
}
@fragment fn fs_main(i: Vertex) -> @location(0) vec4f {
  let p = i.p; let n = normalize(i.n);
  let v = normalize(vec3f(0,0.96,0)+6.0*eyeAxis()-p);
  let nv = clamp(dot(n,v),0.001,1.0);
  var color = vec3f(0);
  if (i.id < 1.5) {
    let l = normalize(vec3f(2.0,1.9,-1.5)-p);
    let nl = max(0.001,dot(n,l));
    let tv = textureSampleLevel(cloth,linearClamp,charlieSheenTableUv(nv,0.48),0).rg;
    let tl = textureSampleLevel(cloth,linearClamp,charlieSheenTableUv(nl,0.48),0).rg;
    let tint = vec3f(0.64,0.22,0.19);
    let rim = charlieSheen(dot(n,normalize(v+l)),nv,nl,0.48,tv.x,tl.x);
    let fill = max(shIrradiance(sh,n),vec3f(0))/3.141593 + boxes(n,v,p,LTC_IDENTITY);
    let base = vec3f(0.154,0.009,0.026)*select(1.0,1.6,i.id>0.5);
    let r = length(i.local.xz/vec2f(0.59,0.355));
    let grain = fract(52.982*fract(dot(floor(i.clip.xy),vec2f(0.06711,0.005838))));
    color = (base*fill*charlieSheenBaseScale(tv.y,tint)+tint*nl*rim*1.6)
      *(0.18+0.82*smoothstep(0.93,1.52,r))*(0.76+0.48*grain);
  } else {
    let glass = i.id < 2.5;
    let rough = select(select(0.45,0.2,i.id>3.5),0.14,glass);
    var f0 = vec3f(0.97,0.56,0.19);
    if (glass) { f0 = vec3f(0.052); }
    else if (i.id<3.5) {
      f0 = thinFilmFresnel(nv,camera.film,1.46,vec3f(0.19,0.54,1.38),vec3f(3.6,2.2,1.9));
    }
    let uv = ltcTableUv(rough,nv);
    let inv = ltcInverseMatrix(textureSampleLevel(matrixTable,linearClamp,uv,0));
    color = boxes(n,v,p,inv)*ltcSpecularScale(textureSampleLevel(amp,linearClamp,uv,0),f0);
    let ab = textureSampleLevel(dfg,linearClamp,splitSumDfgUv(nv,rough),0).rg;
    let light = textureSampleLevel(room,wrap,shEquirectUv(reflect(-v,n)),splitSumLevel(rough,6u)).rgb;
    color += splitSumSpecular(light,ab,f0)+light*multiscatterCompensation(ab,multiscatterAverageAlbedoAt(average,rough),f0);
    if (glass) {
      // Approximate a thick heel and a liquid meniscus, without a second internal mesh.
      let wall = max(abs(i.local.x)/0.65,abs(i.local.z)/0.38);
      let x = dot(refract(-v,n,0.65),vec3f(1,0,0));
      let level = p.y - 0.014*pow(wall,8.0);
      let liquid = smoothstep(0.538,0.558,level)*(1.0-smoothstep(1.265,1.272,level));
      let path = mix(0.055,0.29+0.61*nv,liquid);
      let transmitted = exp(-vec3f(1.2,3.7,7.8)*path);
      // Bent strips of light through the side walls and rolled heel.
      let heel = exp(-abs(level-0.508)*110.0);
      let meniscus = exp(-abs(level-1.267)*260.0);
      let stripe = exp(-abs(x+0.28)*36.0)+0.6*exp(-abs(x-0.37)*47.0);
      let back = 0.14+1.65*pow(max(0.0,1.11-p.y+0.52*p.x),2.0);
      let caustic = (0.03+pow(nv,3.0))*(stripe*2.1+heel*1.25+meniscus*0.49);
      color += transmitted*vec3f(1,0.65,0.37)*(back*nv+caustic);
      color += vec3f(0.83,0.25,0.04)*liquid*exp(-abs(level-0.558)*29.0);
    }
  }
  return vec4f(color,1);
}
