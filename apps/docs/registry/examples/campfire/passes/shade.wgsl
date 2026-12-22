// What the fire's lamp can see of the ground around them.
import { Props, shadePoint, groundHeight, seenPastLog, seenPastStone } from "../campfire.wgsl";
import { VolumeLamp } from "../../../volume-lighting/volume-lighting.wgsl";
@group(0) @binding(0) var<uniform> props: Props;
@group(0) @binding(1) var<storage, read> lamp: VolumeLamp;
@group(0) @binding(2) var shade: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(shade);
  if (any(id.xy >= size)) { return; }
  let p = shadePoint((vec2f(id.xy) + 0.5) / vec2f(size));
  let world = vec3f(p.x, groundHeight(p) + 0.006, p.y);
  var open = 1.0;
  for (var k = 0u; k < 8u; k++) { open *= seenPastLog(world, lamp, props.logs[k]); }
  for (var k = 0u; k < props.stoneCount; k++) { open *= seenPastStone(world, lamp, props.stones[k]); }
  textureStore(shade, id.xy, vec4f(open, 0.0, 0.0, 1.0));
}
