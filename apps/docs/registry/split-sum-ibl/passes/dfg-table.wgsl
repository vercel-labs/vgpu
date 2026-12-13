// The DFG table pass of `split-sum-ibl`: texel (i, j) of a size x size rgba16float storage texture holds
// splitSumDfg(nv, roughness, sampleCount) in rg, with nv = (i + 0.5) / size and roughness =
// (j + 0.5) / size, b = 0, a = 1. Run once: the table depends on nothing else.
import { splitSumDfg } from "../split-sum-ibl.wgsl";

struct DfgTable {
  sampleCount: u32,
  _pad0: u32,
  _pad1: u32,
  _pad2: u32,
}

@group(0) @binding(0) var<uniform> table: DfgTable;
@group(0) @binding(1) var dfg: texture_storage_2d<rgba16float, write>;

@compute @workgroup_size(8, 8)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(dfg);
  if (any(id.xy >= size)) {
    return;
  }
  let at = (vec2f(id.xy) + 0.5) / vec2f(size);
  textureStore(dfg, id.xy, vec4f(splitSumDfg(at.x, at.y, table.sampleCount), 0.0, 1.0));
}
