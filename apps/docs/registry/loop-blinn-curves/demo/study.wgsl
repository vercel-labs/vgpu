struct Study { size: vec2f, time:f32, _pad:f32 }
@group(0) @binding(0) var<uniform> study: Study;
@group(0) @binding(1) var mask: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) pixel:vec4f) -> @location(0) vec4f {
  let p = (pixel.xy-.5*study.size)/study.size.y;
  let a = atan2(p.y,p.x)+study.time*.35;
  let t = .5+.5*cos(3.*a+length(p)*9.);
  let pigment = mix(vec3f(.84,.05,.12),vec3f(1.,.67,.22),t);
  let coverage = textureLoad(mask,vec2i(pixel.xy),0).r;
  return vec4f(mix(vec3f(.014,.006,.065),pigment,coverage),1.);
}
