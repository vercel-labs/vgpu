import { stableFluidsPressure } from "../stable-fluids.wgsl";
// The terminal grid fits in one group. Read all old values before any lane
// overwrites its own, including on grids smaller than 8 by 8.
struct Coarse { size: u32, steps: u32, pad0: u32, pad1: u32 }
@group(0) @binding(0) var<uniform> level: Coarse;
@group(0) @binding(1) var<storage,read_write> cells: array<vec2f>;
var<workgroup> values: array<f32,64>;
@compute @workgroup_size(64)
fn cs_main(@builtin(local_invocation_index) lane: u32) {
  let n = level.size;
  let i = min(lane,n*n-1u);
  let x = i%n;
  let y = i/n;
  var f = vec2f(0);
  if (lane<n*n) { f = cells[lane]; }
  values[lane] = f.x;
  for (var k=0u;k<level.steps;k++) {
    workgroupBarrier();
    let sum = values[y*n+(x+1u)%n]+values[y*n+(x+n-1u)%n]
      + values[((y+1u)%n)*n+x]+values[((y+n-1u)%n)*n+x];
    let p = stableFluidsPressure(values[lane],sum,f.y);
    workgroupBarrier();
    values[lane] = p;
  }
  if (lane<n*n) { cells[lane].x = values[lane]; }
}
