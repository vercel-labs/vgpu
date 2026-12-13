import { Bruneton, brunetonCircle, brunetonHorizon, brunetonExtinction } from "../bruneton.wgsl";
@group(0) @binding(0) var<uniform> air: Bruneton;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let q=floor(uv*vec2f(256.,64.))/vec2f(255.,63.);
  let r=air.ray.w+air.ozone.w*q.y*q.y;
  let mu=mix(brunetonHorizon(air,r),1.,q.x*q.x);
  let top=air.ray.w+air.ozone.w;
  let dt=(sqrt(max(0.,r*r*mu*mu+(top-r)*(top+r)))-r*mu)/80.;
  var tau=vec3f(0.);
  for(var j=0;j<80;j++){
    let d=(f32(j)+.5)*dt;
    tau+=brunetonExtinction(air,length(vec2f(d*brunetonCircle(mu),r+d*mu))-air.ray.w)*dt;
  }
  return vec4f(exp(-tau),1.);
}
