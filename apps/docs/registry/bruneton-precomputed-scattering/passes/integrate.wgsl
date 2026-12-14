import { Bruneton, brunetonDecode, brunetonExtinction, brunetonLookup, brunetonAtlas } from "../bruneton.wgsl";
@group(0) @binding(0) var<uniform> air: Bruneton;
@group(0) @binding(1) var density: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let ray=brunetonDecode(air,uv);
  let dt=ray.distance/32.;
  var tr=vec3f(1.);
  var value=vec3f(0.);
  for(var j=0;j<32;j++){
    let p=ray.p+ray.v*(f32(j)+.5)*dt;
    let halfStep=exp(-.5*dt*brunetonExtinction(air,length(p)-air.ray.w));
    value+=tr*halfStep*brunetonLookup(density,samp,brunetonAtlas(air,p,ray.v,ray.sun))*dt;
    tr*=halfStep*halfStep;
  }
  return vec4f(value,1.);
}
