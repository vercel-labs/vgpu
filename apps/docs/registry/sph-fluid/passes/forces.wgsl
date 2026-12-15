import { SpatialHashGridParams, spatialHashCell, spatialHashGridStart, spatialHashGridStep } from "../../spatial-hash-grid/spatial-hash-grid.wgsl";
import { sphSpikyGradient, sphViscosityLaplacian } from "../sph-fluid.wgsl";

struct Material { mass: f32, restDensity: f32, stiffness: f32, viscosity: f32 }
@group(0) @binding(0) var<uniform> grid: SpatialHashGridParams;
@group(0) @binding(1) var<storage, read> positions: array<vec4f>;
@group(0) @binding(2) var<storage, read> offsets: array<u32>;
@group(0) @binding(3) var<storage, read> counts: array<u32>;
@group(0) @binding(4) var<storage, read> indices: array<u32>;
@group(0) @binding(5) var<storage, read> densities: array<f32>;
@group(0) @binding(6) var<storage, read> velocities: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> accelerations: array<vec4f>;
@group(0) @binding(8) var<uniform> material: Material;

// Free surfaces cannot sustain tension.
fn pressure(rho: f32) -> f32 {
  return material.stiffness * max(0.0, rho - material.restDensity);
}

@compute @workgroup_size(128)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&positions)) { return; }
  let p = positions[i].xyz;
  let h = grid.cellSize;
  let start = spatialHashGridStart(spatialHashCell(p, grid.dimensions, h));
  let pi = pressure(densities[i]);
  var force = vec3f(0);
  for (var cell = 0u; cell < 27u; cell++) {
    let key = spatialHashGridStep(start, cell, grid.dimensions);
    if (key >= arrayLength(&counts)) { continue; }
    for (var k = 0u; k < counts[key]; k++) {
      let j = indices[offsets[key] + k];
      let delta = p - positions[j].xyz;
      let r = length(delta);
      if (i == j || r >= h) { continue; }
      let push = -0.5 * (pi + pressure(densities[j])) * sphSpikyGradient(delta, h);
      let dv = velocities[j].xyz - velocities[i].xyz;
      let drag = material.viscosity * dv * sphViscosityLaplacian(r, h);
      force += (push + drag) * (material.mass / densities[j]);
    }
  }
  accelerations[i] = vec4f(force / densities[i], 0);
}
