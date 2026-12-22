import { xdogThreshold } from "../flow-xdog-lines.wgsl";

struct XdogTone { epsilon: f32, phi: f32 }
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var original: texture_2d<f32>;
@group(0) @binding(2) var<uniform> params: XdogTone;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let pixel = vec2i(pos.xy);
  let value = textureLoad(src, pixel, 0).r;
  let grey = xdogThreshold(value, params.epsilon, params.phi);
  return vec4f(vec3f(grey), textureLoad(original, pixel, 0).a);
}
