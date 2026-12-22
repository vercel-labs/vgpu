// The sun stands still, so the shadows of the land are worked out once: how much of it each place sees.
import { LAND, FAR, landHeight } from "../ashfall.wgsl";
struct Shade { sun: vec3f, width: f32 }
@group(0) @binding(0) var<uniform> shade: Shade;
@group(0) @binding(1) var land: texture_2d<f32>;
@group(0) @binding(2) var ridges: texture_2d<f32>;
@group(0) @binding(3) var linear: sampler;
@group(0) @binding(4) var sunlit: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = textureDimensions(sunlit);
  if (any(id.xy >= n)) { return; }
  let p = ((vec2f(id.xy) + 0.5) / vec2f(n) - 0.5) * shade.width;
  let here = vec3f(p.x, landHeight(land, ridges, linear, p).x, p.y);
  var lit = 1.0;
  var step = 26.0;
  var reach = 14.0;
  for (var i = 0; i < 24; i++) {
    let s = here + shade.sun * reach;
    lit = min(lit, smoothstep(-0.05, 0.07, (s.y - landHeight(land, ridges, linear, s.xz).x) / reach));
    reach += step;
    step *= 1.22;
  }
  textureStore(sunlit, id.xy, vec4f(lit, 0.0, 0.0, 1.0));
}
