import { Bruneton, brunetonSky, brunetonAerial, brunetonIrradiance } from "./bruneton.wgsl";
@group(0) @binding(0) var<uniform> air: Bruneton;
@group(0) @binding(1) var molecular: texture_2d<f32>;
@group(0) @binding(2) var aerosol: texture_2d<f32>;
@group(0) @binding(3) var multiple: texture_2d<f32>;
@group(0) @binding(4) var samp: sampler;
@group(0) @binding(5) var transmittance: texture_2d<f32>;
@group(0) @binding(6) var irradiance: texture_2d<f32>;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let i=i32(uv.x*11.);
  let p=vec3f(0.,6360.002,0.);
  let sun=vec3f(0.,.6,.8);
  let up=vec3f(0.,1.,0.);
  let e=brunetonIrradiance(air,transmittance,irradiance,samp,p,up,sun);
  let fog=brunetonAerial(air,molecular,aerosol,multiple,transmittance,samp,p,p+up*60.,sun);
  if(i==3){return vec4f(e.sun,1.);}
  if(i==4){return vec4f(e.sky,1.);}
  if(i==5){return vec4f(fog.transmittance,1.);}
  if(i==6){return vec4f(fog.radiance,1.);}
  if(i==8){return vec4f(brunetonSky(air,molecular,aerosol,multiple,transmittance,samp,up*6800.,-up,sun).radiance,1.);}
  if(i==9){return vec4f(brunetonAerial(air,molecular,aerosol,multiple,transmittance,samp,p,p+up*5.,sun).transmittance,1.);}
  if(i==10){return vec4f(brunetonAerial(air,molecular,aerosol,multiple,transmittance,samp,p,p+up*5.,sun).radiance,1.);}
  let v=select(select(up,vec3f(.8,.6,0.),i==1),vec3f(1.,0.,0.),i==2);
  let sky=brunetonSky(air,molecular,aerosol,multiple,transmittance,samp,select(p,up*6800.,i==7),v,sun);
  return vec4f(sky.radiance,sky.transmittance.x);
}
