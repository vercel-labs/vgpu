struct XdogFlow { sigma: f32 }
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var flow: texture_2d<f32>;
@group(0) @binding(2) var linearSampler: sampler;
@group(0) @binding(3) var<uniform> params: XdogFlow;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let last = vec2i(textureDimensions(flow)) - 1;
  let texel = 1.0 / vec2f(textureDimensions(flow));
  let tangent = textureLoad(flow, vec2i(pos.xy), 0).xy;
  var total = textureLoad(src, vec2i(pos.xy), 0).r;
  var mass = 1.0;
  for (var side = -1; side <= 1; side += 2) {
    var direction = f32(side) * tangent;
    var point = pos.xy;
    for (var i = 1; f32(i) < 2.0 * params.sigma; i++) {
      point += direction;
      let z = f32(i) / params.sigma;
      let w = exp(-0.5 * z * z);
      total += w * textureSampleLevel(src, linearSampler, point * texel, 0.0).r;
      mass += w;
      // Eigenvector signs are arbitrary. Orient the next step before advancing;
      // interpolating unsigned tangents directly could cancel them at a sign seam.
      let t = textureLoad(flow, clamp(vec2i(point), vec2i(0), last), 0).xy;
      direction = select(t, -t, dot(direction, t) < 0.0);
    }
  }
  return vec4f(total / mass, 0, 0, 1);
}
