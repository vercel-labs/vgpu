import { View, Lot, viewProjection } from "../city.wgsl";
import { DepthPyramidBounds, depthPyramidProjectBox } from "../../../depth-pyramid-culling/depth-pyramid-culling.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage,read> lots: array<Lot>;
@group(0) @binding(2) var<storage,read_write> boxes: array<DepthPyramidBounds>;
@group(0) @binding(3) var<uniform> size: vec2u;
@group(0) @binding(4) var<uniform> sweep: f32;
@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i>=arrayLength(&boxes)) { return; }
  let lot = lots[i];
  let extent = vec3f(17.5*lot.scale.x,0.5*lot.movement.w,17.5*lot.scale.z+sweep);
  let center = lot.origin.xyz+vec3f(0,extent.y,0);
  let delta = center-view.eye;
  let depth = dot(delta,view.forward)+dot(extent,abs(view.forward));
  let screen = abs(vec2f(dot(delta,view.right),dot(delta,view.up)));
  let reach = vec2f(dot(extent,abs(view.right)),dot(extent,abs(view.up)));
  // The clear value is beyond the district. Reserve 1 for frustum rejects.
  if (depth<0.5 || any(screen-reach>view.size*depth/(2.0*view.focal))) {
    boxes[i] = DepthPyramidBounds(vec4f(0),1.0);
    return;
  }
  var box = depthPyramidProjectBox(viewProjection(view),center-extent,center+extent,size,0.5);
  box.nearest = max(0.0,box.nearest-0.000002);
  boxes[i] = box;
}
