import { BRUNETON_SPLIT, Bruneton, brunetonDecode, brunetonDensities, brunetonCircle, brunetonPhase, brunetonRadiance, brunetonAtlas, brunetonIrradiance, brunetonTransmission } from "../bruneton.wgsl";
@group(0) @binding(0) var<uniform> air: Bruneton;
@group(0) @binding(1) var molecular: texture_2d<f32>;
@group(0) @binding(2) var aerosol: texture_2d<f32>;
@group(0) @binding(3) var multiple: texture_2d<f32>;
@group(0) @binding(4) var samp: sampler;
@group(0) @binding(5) var transmittance: texture_2d<f32>;
@group(0) @binding(6) var irradiance: texture_2d<f32>;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let ray=brunetonDecode(air,uv);
  let rho=brunetonDensities(air,ray.p.y-air.ray.w);
  var r=vec3f(0.);
  var m=vec3f(0.);
  var weight=vec2f(0.);
  // Equal solid angles; normalise both lobes separately to preserve constant radiance.
  for(var j=0;j<32;j++){
    let y=(f32(j)+.5)/16.-1.;
    let phi=f32(j)*2.39996323;
    let w=vec3f(cos(phi)*brunetonCircle(y),y,sin(phi)*brunetonCircle(y));
    let q=brunetonAtlas(air,ray.p,w,ray.sun);
    var incoming=brunetonRadiance(air,molecular,aerosol,multiple,samp,q,dot(w,ray.sun));
    if(q.y<BRUNETON_SPLIT){
      let b=ray.p.y*y;
      let d=-b-sqrt(max(0.,b*b+(air.ray.w-ray.p.y)*(air.ray.w+ray.p.y)));
      let p=ray.p+w*d;
      let e=brunetonIrradiance(air,transmittance,irradiance,samp,p,normalize(p),ray.sun);
      let tr=brunetonTransmission(air,transmittance,samp,p,-w)/max(vec3f(1e-6),brunetonTransmission(air,transmittance,samp,ray.p,-w));
      incoming+=saturate(tr)*air.phase.y*(e.sun+e.sky)/3.14159265;
    }
    let phase=brunetonPhase(dot(ray.v,w),air.phase.x);
    r+=phase.x*incoming;
    m+=phase.y*incoming;
    weight+=phase;
  }
  return vec4f(air.ray.xyz*rho.x*r/weight.x+air.medium.z*rho.y*m/weight.y,1.);
}
