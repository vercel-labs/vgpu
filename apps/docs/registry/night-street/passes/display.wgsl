@group(0) @binding(0) var src: texture_2d<f32>;
struct Display { linear: u32 }
@group(0) @binding(1) var<uniform> display: Display;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let c = textureLoad(src,vec2i(p.xy),0).rgb;
  return vec4f(select(c,sqrt(c),display.linear == 1u),1.0);
}
