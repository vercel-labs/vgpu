@group(0) @binding(0) var picture: texture_2d<f32>;
struct Decode { on: u32 }
@group(0) @binding(1) var<uniform> decode: Decode;
@fragment fn fs_main(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let c = textureLoad(picture, vec2u(at.xy), 0).rgb;
  let l = select(c / 12.92, pow((c + 0.055) / 1.055, vec3f(2.4)), c > vec3f(0.04045));
  return vec4f(select(c, l, decode.on == 1u), 1.0);
}
