@group(0) @binding(0) var image: texture_2d<f32>;
@fragment fn fs_main(@location(0) uv: vec2f, @builtin(position) p: vec4f) -> @location(0) vec4f {
  let v = uv - 0.5;
  let hdr = textureLoad(image,vec2i(p.xy),0).rgb;
  let exposed = hdr * vec3f(16.,14.,14.) * (1.0-dot(v,v)*0.94);
  let curved = pow(max(exposed,vec3f(0.)),vec3f(1.38));
  let film = curved / (curved + 0.82);
  let luma = dot(film,vec3f(0.2126,0.7152,0.0722));
  let color = saturate(mix(vec3f(luma),film,1.32) + vec3f(0.001,0.012,0.029)*(1.-luma));
  return vec4f(pow(color,vec3f(0.49)),1.);
}
