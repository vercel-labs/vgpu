import { ShorelineOptions, shorelineMask, shorelinePhase } from "./shoreline.wgsl";
@group(0) @binding(0) var<uniform> options: ShorelineOptions;
@group(0) @binding(1) var<storage,read_write> results: array<vec4f>;
@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let d = (f32(i%256u)-64.0)/32.0;
  let w = f32(i/256u);
  // Offset the grid from phase wraps where f32 and double can round to opposite sides.
  let phase = shorelinePhase(options,(f32(i%61u)-30.0)/8.0,(f32(i%31u)-15.0)/16.0+1.0/256.0);
  let m = shorelineMask(options,d,w*w/64.0,phase);
  results[i] = vec4f(m.water,m.wet,m.foam,phase);
}
