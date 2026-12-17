import { SpatialHashGridParams, spatialHashCell, spatialHashGridStart, spatialHashGridStep } from "../../spatial-hash-grid/spatial-hash-grid.wgsl";
import { sphSpikyGradient } from "../../sph-fluid/sph-fluid.wgsl";
import { ImplicitViscosityState, implicitViscosityInverse } from "../implicit-viscosity.wgsl";

struct Operator { scale: f32, initial: u32 }
@group(0) @binding(0) var<uniform> grid: SpatialHashGridParams;
@group(0) @binding(1) var<storage, read> positions: array<vec4f>;
@group(0) @binding(2) var<storage, read> offsets: array<u32>;
@group(0) @binding(3) var<storage, read> counts: array<u32>;
@group(0) @binding(4) var<storage, read> indices: array<u32>;
@group(0) @binding(5) var<storage, read> densities: array<f32>;
@group(0) @binding(6) var<storage, read> direction: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> state: array<ImplicitViscosityState>;
@group(0) @binding(8) var<uniform> op: Operator;

@compute @workgroup_size(128)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&positions)) { return; }
  let x = positions[i].xyz;
  let h = grid.cellSize;
  let start = spatialHashGridStart(spatialHashCell(x, grid.dimensions, h));
  let v = direction[i].xyz;
  var diagonal = mat3x3f(1,0,0, 0,1,0, 0,0,1);
  var drag = vec3f(0);
  // Weiler et al. (2018), eqs. 9–10. Apply each rank-one block without storing edges.
  for (var cell = 0u; cell < 27u; cell++) {
    let key = spatialHashGridStep(start, cell, grid.dimensions);
    if (key >= arrayLength(&counts)) { continue; }
    for (var k = 0u; k < counts[key]; k++) {
      let j = indices[offsets[key] + k];
      let d = x - positions[j].xyz;
      let rr = dot(d, d);
      if (rr == 0 || rr >= h*h) { continue; }
      let w = -sphSpikyGradient(d,h) * (op.scale / (densities[i]*densities[j]*(rr+0.01*h*h)));
      drag += w * dot(d, v-direction[j].xyz);
      if (op.initial != 0u) { diagonal += mat3x3f(w*d.x, w*d.y, w*d.z); }
    }
  }
  if (op.initial != 0u) {
    // x0 = b, so r0 = b - (b + drag). Avoid subtracting two nearly equal velocities.
    let inv = implicitViscosityInverse(diagonal);
    let z = inv * (-drag);
    state[i].inverse = inv;
    state[i].residual = -drag;
    state[i].z = z;
    state[i].dots = vec3f(dot(-drag,z),dot(v,v),dot(drag,drag));
  } else {
    state[i].product = v + drag;
    state[i].dots = vec3f(dot(v,v+drag),0,0);
  }
}
