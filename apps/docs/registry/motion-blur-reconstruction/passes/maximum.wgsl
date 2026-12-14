import { motionBlurVelocity } from "../motion-blur-reconstruction.wgsl";
@group(0) @binding(0) var velocities: texture_2d<f32>;
@group(0) @binding(1) var<uniform> neighbourhood: u32;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec2f {
  let tile = vec2i(p.xy);
  let lo = select(tile*16,max(tile-1,vec2i(0)),neighbourhood!=0u);
  let hi = min(vec2i(textureDimensions(velocities)),select(tile*16+16,tile+2,neighbourhood!=0u));
  var best = vec2f(0);
  var longest = 0.0;
  for (var y=lo.y; y<hi.y; y++) {
    for (var x=lo.x; x<hi.x; x++) {
      let v = textureLoad(velocities,vec2i(x,y),0).xy;
      // Speeds over the cap tie; strict comparison keeps the first in row order.
      let squared = min(256.0,dot(v,v));
      if (squared>longest) { best = v; longest = squared; }
    }
  }
  return motionBlurVelocity(best);
}
