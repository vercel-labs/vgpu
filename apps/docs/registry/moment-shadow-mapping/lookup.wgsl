import { momentShadow, momentShadowEncode, momentShadowSample } from "./moments.wgsl";
@group(0) @binding(0) var image: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  switch (i32(p.x)) {
    case 0: { return momentShadowSample(image, vec2f(0, 1), -1); }
    case 1: { return momentShadowSample(image, vec2f(6.0, 5.5) / 16.0, 0); }
    case 2: { return momentShadowSample(image, vec2f(0.3), 99); }
    case 3: {
      // At the endpoint the biased distribution still has only two nodes.
      return vec4f(momentShadow(vec4f(0.5), 1.0), momentShadow(momentShadowEncode(0.0), 1.0),
                   momentShadow(momentShadowEncode(0.0), 0.0), 1.0);
    }
    default: { return momentShadowSample(image, vec2f(1.5), 0); }
  }
}
