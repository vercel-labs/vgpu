import { View, Lot, project } from "../city.wgsl";
import { DepthPyramidBounds } from "../../depth-pyramid-culling/depth-pyramid-culling.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage,read> lots: array<Lot>;
@group(0) @binding(2) var<storage,read_write> boxes: array<DepthPyramidBounds>;
@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i>=arrayLength(&lots)) { return; }
  let lot = lots[i];
  var lo = vec2f(1e8);
  var hi = -lo;
  var near = 1e8;
  var far = -near;
  for (var k=0u;k<8u;k++) {
    let signs = vec3f(vec3u(k,k>>1u,k>>2u)&vec3u(1u))-vec3f(0.5,0,0.5);
    let p = project(view,lot.origin.xyz+lot.scale.xyz*signs);
    let pixel = (0.5+vec2f(0.5,-0.5)*p.xy/max(p.w,0.5))*view.size;
    lo=min(lo,pixel); hi=max(hi,pixel); near=min(near,p.w); far=max(far,p.w);
  }
  // Empty pixels are cleared to .99, beyond every building but before the
  // reserved depth 1 used for frustum rejects. Never reject near-plane straddlers.
  let outside = far<0.5 || (near>=0.5 && (any(hi<vec2f(0)) || any(lo>=view.size)));
  let rect = clamp(vec4f(floor(lo),ceil(hi)),vec4f(0),view.size.xyxy-1.0);
  boxes[i] = DepthPyramidBounds(rect,select(max(0.0,near-0.01)/8192.0,1.0,outside));
}
