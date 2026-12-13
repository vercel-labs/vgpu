import { stableFluidsPressure } from "../stable-fluids.wgsl";
// A level stores (pressure, divergence) together. No per-sweep uniforms.
@group(0) @binding(0) var<storage,read> previous: array<vec2f>;
@group(0) @binding(1) var<storage,read_write> next: array<vec2f>;
@compute @workgroup_size(8,8)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let n = u32(round(sqrt(f32(arrayLength(&previous)))));
  if (any(id.xy >= vec2u(n))) { return; }
  let i = id.y*n+id.x;
  let row = id.y*n;
  let sum = previous[row+(id.x+1u)%n].x + previous[row+(id.x+n-1u)%n].x
    + previous[((id.y+1u)%n)*n+id.x].x + previous[((id.y+n-1u)%n)*n+id.x].x;
  let f = previous[i];
  next[i] = vec2f(stableFluidsPressure(f.x,sum,f.y),f.y);
}
