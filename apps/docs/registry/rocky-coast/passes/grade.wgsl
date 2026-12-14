@group(0) @binding(0) var hdr: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let p = frag.xy / vec2f(textureDimensions(hdr)) - 0.5;
  let rgb = max(textureLoad(hdr, vec2i(frag.xy), 0).rgb, vec3f(0));
  let exposed = rgb * (1.6 - 0.58 * dot(p,p));
  let tone = pow(exposed / (1.0 + exposed), vec3f(0.454545));
  let contrast = tone * (0.83 + 0.39 * smoothstep(0.27, 0.77, tone.g));
  return vec4f(saturate(contrast * vec3f(0.99,1.0,1.035)), 1);
}
