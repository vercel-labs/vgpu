import { BRUNETON_IRRADIANCE, Bruneton, brunetonCircle, brunetonSunCos, brunetonRadiance, brunetonAtlas } from "../bruneton.wgsl";
@group(0) @binding(0) var<uniform> air: Bruneton;
@group(0) @binding(1) var molecular: texture_2d<f32>;
@group(0) @binding(2) var aerosol: texture_2d<f32>;
@group(0) @binding(3) var multiple: texture_2d<f32>;
@group(0) @binding(4) var samp: sampler;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let q=floor(uv*BRUNETON_IRRADIANCE)/(BRUNETON_IRRADIANCE-1.);
  let p=vec3f(0.,air.ray.w+air.ozone.w*q.y*q.y,0.);
  let ms=brunetonSunCos(q.x);
  let sun=vec3f(brunetonCircle(ms),ms,0.);
  var value=vec3f(0.);
  for(var j=0;j<128;j++){
    let y=sqrt((f32(j)+.5)/128.);
    let phi=f32(j)*2.39996323;
    let v=vec3f(cos(phi)*brunetonCircle(y),y,sin(phi)*brunetonCircle(y));
    value+=brunetonRadiance(air,molecular,aerosol,multiple,samp,brunetonAtlas(air,p,v,sun),dot(v,sun));
  }
  return vec4f(value*(3.14159265/128.),1.);
}
