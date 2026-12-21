import { ShorelineOptions, shorelineMask } from "./shoreline.wgsl";
@group(0) @binding(0) var<uniform> options: ShorelineOptions;
@group(0) @binding(1) var<storage,read_write> results: array<vec4f>;
@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let d = (f32(i%256u)-64.0)/32.0;
  let w = f32(i/256u);
  let m = shorelineMask(options,d,w*w/64.0);
  results[i] = vec4f(m.water,m.wet,m.foam,0.0);
}
