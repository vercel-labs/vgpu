import { Bruneton, brunetonSky, brunetonAerial, brunetonIrradiance } from "../../bruneton-precomputed-scattering/bruneton.wgsl";
import { ggxSpecular } from "../../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
import { simplexNoise3 } from "../../simplex-noise/simplex-noise.wgsl";
import { oklabMix, oklabSrgbFromLinear } from "../../oklab-color/oklab-color.wgsl";
import { filmicToneCurvesReinhard } from "../../filmic-tone-curves/filmic-tone-curves.wgsl";
import { pcgHash2d, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";
struct Camera { lens: vec4f, orbit: vec4f }
@group(0) @binding(0) var<uniform> air: Bruneton;
@group(0) @binding(1) var molecular: texture_2d<f32>;
@group(0) @binding(2) var aerosol: texture_2d<f32>;
@group(0) @binding(3) var multiple: texture_2d<f32>;
@group(0) @binding(4) var samp: sampler;
@group(0) @binding(5) var transmittance: texture_2d<f32>;
@group(0) @binding(6) var irradiance: texture_2d<f32>;
@group(0) @binding(7) var<uniform> camera: Camera;

fn turn(p: vec2f, a: f32) -> vec2f {
  return p*cos(a)+vec2f(-p.y,p.x)*sin(a);
}
fn orbitPoint(p: vec3f) -> vec3f {
  return vec3f(turn(p.xy,camera.orbit.x),p.z);
}
fn stars(v: vec3f) -> vec3f {
  let grid=vec2f(atan2(v.z,v.x),asin(clamp(v.y,-1.,1.)))*210.;
  let h=pcgHash2d(vec2u(floor(grid+1000.)));
  let brightness=pow(pcgHashToUnit(h.x),90.);
  let offset=vec2f(f32(h.y&255u),f32((h.y>>8u)&255u))/512.+.25;
  let d=length(fract(grid)-offset);
  return vec3f(.00007,.00013,.00032)+vec3f(.08,.10,.13)*brightness*exp(-105.*d*d);
}
fn terrain(p: vec3f) -> f32 {
  var f=0.;
  var gain=1.;
  var q=p;
  for(var i=0;i<8;i++){
    f+=gain*simplexNoise3(q,21u);
    gain*=.55;
    q=q*2.07+vec3f(1.7,3.1,7.9);
  }
  return f;
}
fn cloudDeck(p: vec3f) -> f32 {
  var q=p/420.;
  q.z+=.27*simplexNoise3(q*.72,9u);
  q.x+=.31*simplexNoise3(q*.63,15u);
  q.z*=1.6;
  var coverage=.42*simplexNoise3(q*.4,8u);
  var gain=.62;
  for(var j=0;j<8;j++){
    coverage+=gain*simplexNoise3(q,4u);
    gain*=.69;
    q=q*2.03+vec3f(1.2,3.1,5.7);
  }
  return smoothstep(.015,.59,coverage)*(.84+.16*simplexNoise3(p/8.,6u));
}
fn ground(p: vec3f, v: vec3f, sun: vec3f) -> vec3f {
  let n=normalize(p);
  let e=brunetonIrradiance(air,transmittance,irradiance,samp,p,n,sun);
  let q=orbitPoint(p);
  let h=terrain(q/960.);
  let land=smoothstep(.09,.105,h);
  let soil=oklabMix(vec3f(.028,.054,.022),vec3f(.32,.20,.099),smoothstep(.15,.75,h));
  let ocean=mix(vec3f(.003,.018,.044),vec3f(.01,.11,.13),smoothstep(.042,.102,h));
  let glint=ggxSpecular(n,-v,sun,.085,vec3f(.021));
  let shadow=cloudDeck(q+orbitPoint(sun)*6./max(.08,dot(n,sun)));
  let light=e.sun*(1.-.83*shadow);
  return mix(ocean,soil,land)*(light+e.sky+.001)/3.14159+(1.-land)*glint*light;
}
fn intersect(eye: vec3f,v: vec3f,r: f32) -> f32 {
  let b=dot(eye,v);
  let d=b*b+r*r-dot(eye,eye);
  if(d<=0. || b>=0.){return -1.;}
  return -b-sqrt(d);
}
fn scene(eye: vec3f,v: vec3f,sun: vec3f) -> vec3f {
  let surface=intersect(eye,v,air.ray.w);
  var light=vec3f(0.);
  if(surface>0.){
    let p=eye+surface*v;
    let fog=brunetonAerial(air,molecular,aerosol,multiple,transmittance,samp,eye,p,sun);
    light=fog.radiance+fog.transmittance*ground(p,v,sun);
  }else{
    let sky=brunetonSky(air,molecular,aerosol,multiple,transmittance,samp,eye,v,sun);
    let disc=1.-smoothstep(.004,.005,length(v-sun));
    light=sky.radiance+sky.transmittance*(stars(orbitPoint(v))+vec3f(disc*14000.));
  }
  let deck=intersect(eye,v,air.ray.w+6.);
  if(deck>0.){
    let p=eye+deck*v;
    let n=normalize(p);
    let q=orbitPoint(p);
    let opacity=cloudDeck(q);
    let shade=cloudDeck(q+orbitPoint(sun)*4.);
    let e=brunetonIrradiance(air,transmittance,irradiance,samp,p,n,sun);
    let fog=brunetonAerial(air,molecular,aerosol,multiple,transmittance,samp,eye,p,sun);
    // A low sun still illuminates the sides of broken clouds. Face a fraction
    // of the unresolved facets towards the light, not just the shell normal.
    let side=brunetonIrradiance(air,transmittance,irradiance,samp,p,sun,sun);
    let edge=max(0.,opacity-shade);
    let white=(e.sun*(1.3-.65*shade)+side.sun*(.18+1.6*edge)+.74*e.sky+.0015)*.34;
    light=mix(light,fog.radiance+fog.transmittance*white,opacity);
  }
  return light;
}
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let screen=turn((uv-.5)*vec2f(camera.lens.x,-1.),.19)/camera.lens.y;
  let pitch=-.45+camera.lens.w;
  let ray=normalize(vec3f(turn(vec2f(1.,screen.y*.81),pitch),screen.x*.81));
  let rotated=turn(ray.xz,camera.lens.z);
  let v=vec3f(rotated.x,ray.y,rotated.y);
  let angle=camera.orbit.y-camera.orbit.x;
  let sun=vec3f(.45360*cos(angle),sin(angle),.89121*cos(angle));
  let eye=vec3f(0.,6780.,0.);
  let light=scene(eye,v,sun);
  let grain=pcgHashToUnit(pcgHash2d(vec2u(uv*camera.orbit.zw)).x)-.5;
  let rgb=pow(filmicToneCurvesReinhard(light*vec3f(14.,15.,19.)),vec3f(1.35,1.26,1.17));
  return vec4f(saturate(oklabSrgbFromLinear(rgb)+grain/255.),1.);
}
