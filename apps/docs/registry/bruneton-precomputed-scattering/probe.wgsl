import { BRUNETON_TRANSMISSION, BRUNETON_IRRADIANCE, BRUNETON_GRID, BRUNETON_TILE, brunetonBottom, brunetonTop, brunetonAtlasSide, Bruneton, brunetonPhase, brunetonAtlas, brunetonDecode, brunetonSky, brunetonAerial, brunetonIrradiance } from "./bruneton.wgsl";
@group(0) @binding(0) var<uniform> air: Bruneton;
@group(0) @binding(1) var molecular: texture_2d<f32>;
@group(0) @binding(2) var aerosol: texture_2d<f32>;
@group(0) @binding(3) var multiple: texture_2d<f32>;
@group(0) @binding(4) var samp: sampler;
@group(0) @binding(5) var transmittance: texture_2d<f32>;
@group(0) @binding(6) var irradiance: texture_2d<f32>;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let i=i32(uv.x*20.);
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
  if(i==11 || i==12){
    let phi=select(30.,150.,i==12)*3.14159265/180.;
    let low=vec3f(sqrt(1.-.287*.287),.287,0.);
    let slant=vec3f(sqrt(.91)*cos(phi),.3,sqrt(.91)*sin(phi));
    return vec4f(brunetonSky(air,molecular,aerosol,multiple,transmittance,samp,p,slant,low).radiance,1.);
  }
  if(i==13){
    let night=vec3f(sqrt(1.-.25*.25),-.25,0.);
    return vec4f(brunetonSky(air,molecular,aerosol,multiple,transmittance,samp,p,up,night).radiance,1.);
  }
  if(i==14){return vec4f(brunetonPhase(0.,.8),brunetonPhase(1.,.8));}
  if(i==15){
    // Interior of azimuth tile 5, height tile 8. Neither direction is radial.
    let ray=brunetonDecode(air,vec2f(180.5,700.5)/vec2f(256.,1920.));
    return brunetonAtlas(air,ray.p,ray.v,ray.sun);
  }
  if(i==18){
    let atlas=BRUNETON_GRID*BRUNETON_TILE-vec2f(textureDimensions(molecular));
    let t=BRUNETON_TRANSMISSION-vec2f(textureDimensions(transmittance));
    let e=BRUNETON_IRRADIANCE-vec2f(textureDimensions(irradiance));
    return vec4f(length(atlas),length(t),length(e),brunetonTop(air)-brunetonBottom(air));
  }
  if(i==19){
    let horizontal=vec3f(1.,0.,0.);
    let below=brunetonAtlasSide(air,up*6360.,horizontal,sun,true);
    let above=brunetonAtlasSide(air,up*6360.,horizontal,sun,false);
    return vec4f(below.y,above.y,0.,1.);
  }
  if(i>=16){
    let nearTop=up*select(6419.999,6420.001,i==17);
    let sky=brunetonSky(air,molecular,aerosol,multiple,transmittance,samp,nearTop,-up,sun);
    return vec4f(sky.radiance,sky.transmittance.x);
  }
  let v=select(select(up,vec3f(.8,.6,0.),i==1),vec3f(1.,0.,0.),i==2);
  let sky=brunetonSky(air,molecular,aerosol,multiple,transmittance,samp,select(p,up*6800.,i==7),v,sun);
  return vec4f(sky.radiance,sky.transmittance.x);
}
