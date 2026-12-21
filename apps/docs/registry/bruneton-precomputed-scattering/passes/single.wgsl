import { Bruneton, brunetonDecode, brunetonDensities, brunetonExtinction, brunetonSolar } from "../bruneton.wgsl";
@group(0) @binding(0) var<uniform> air: Bruneton;
@group(0) @binding(1) var transmittance: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var<uniform> particle: f32;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let ray=brunetonDecode(air,uv);
  let dt=ray.distance/48.;
  var tr=vec3f(1.);
  var value=vec3f(0.);
  for(var j=0;j<48;j++){
    let p=ray.p+ray.v*(f32(j)+.5)*dt;
    let h=length(p)-air.ray.w;
    let rho=brunetonDensities(air,h);
    let halfStep=exp(-.5*dt*brunetonExtinction(air,h));
    let scatter=mix(air.ray.xyz*rho.x,vec3f(air.medium.z*rho.y),particle);
    value+=tr*halfStep*scatter*brunetonSolar(air,transmittance,samp,p,ray.sun)*dt;
    tr*=halfStep*halfStep;
  }
  return vec4f(value,1.);
}
