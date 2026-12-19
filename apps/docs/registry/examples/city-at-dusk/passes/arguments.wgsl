import { View, Lot, cityOrigin } from "../city.wgsl";
@group(0) @binding(0) var<storage,read> total: array<u32>;
@group(0) @binding(1) var<storage,read_write> args: array<atomic<u32>>;
@group(0) @binding(2) var<storage,read> ids: array<u32>;
@group(0) @binding(3) var<storage,read> lots: array<Lot>;
@group(0) @binding(4) var<storage,read_write> slots: array<u32>;
@group(0) @binding(5) var<uniform> view: View;
@group(0) @binding(6) var<uniform> mode: vec2u;
// The scan supplies the retained building IDs; each model/LOD owns one
// indirect command. Road furniture has a shorter, identical reach in both modes.
@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) gid: vec3u) {
  var i = gid.x;
  if (i>=arrayLength(&lots)) { return; }
  if (i<mode.x && mode.y!=0u) {
    if (i>=total[0]) { return; }
    i=ids[i];
  }
  let lot=lots[i];
  let delta=cityOrigin(lot,view.time)-view.eye;
  let d=length(delta.xz);
  var piece=u32(lot.origin.w);
  if (piece<12u) {
    // Keep the full bays while the facade spans at least forty pixels;
    // the middle tier keeps the silhouette, main piers and every fourth slab.
    let pixels = 30.0*max(lot.scale.x,lot.scale.z)*view.focal/max(length(delta),1.0);
    piece += select(select(0u,12u,pixels<40.0),24u,pixels<15.0);
  } else if (i>=mode.x && piece!=55u) {
    if (d>780.0 || dot(delta,view.forward)< -65.0) { return; }
  }
  let slot=atomicAdd(&args[piece*5u+1u],1u);
  slots[piece*arrayLength(&lots)+slot]=i;
}
