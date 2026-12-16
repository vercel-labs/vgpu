import { structureTensor } from "../anisotropic-kuwahara.wgsl";

@group(0) @binding(0) var src: texture_2d<f32>;

fn readRgb(p: vec2i) -> vec3f {
  return textureLoad(src, clamp(p, vec2i(0), vec2i(textureDimensions(src)) - 1), 0).rgb;
}

@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let p = vec2i(position.xy);
  // Separable derivative of a three-tap binomial approximation to a Gaussian.
  let nw = readRgb(p + vec2i(-1, -1));
  let ne = readRgb(p + vec2i(1, -1));
  let sw = readRgb(p + vec2i(-1, 1));
  let se = readRgb(p + vec2i(1, 1));
  let dx = ne - nw + se - sw + 2.0 * (readRgb(p + vec2i(1, 0)) - readRgb(p - vec2i(1, 0)));
  let dy = sw - nw + se - ne + 2.0 * (readRgb(p + vec2i(0, 1)) - readRgb(p - vec2i(0, 1)));
  // Byte-scale derivatives keep weak gradients representable in half precision.
  return vec4f(structureTensor(dx * (255.0 / 8.0), dy * (255.0 / 8.0)), 1);
}
