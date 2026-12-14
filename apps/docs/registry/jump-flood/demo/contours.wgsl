@group(0) @binding(0) var field: texture_2d<f32>;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(field));
  let d = textureLoad(field, vec2i(uv*size), 0).g / size.y;
  let band = abs(fract(d*34.0+0.5)-0.5);
  let ink = 1.0-smoothstep(0.018,0.078,band);
  let base = select(vec3f(0.035,0.044,0.13),vec3f(0.92,0.25,0.095),d<0.0);
  let line = select(vec3f(0.17,0.83,0.91),vec3f(1.0,0.88,0.57),d<0.0);
  let rgb = mix(base,line,(0.22+0.78*ink)*exp(-3.2*abs(d)));
  return vec4f(mix(rgb,vec3f(1.0,0.96,0.84),exp(-190.0*abs(d))),1.0);
}
