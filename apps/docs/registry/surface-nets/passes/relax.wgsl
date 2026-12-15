import { surfaceNetsCell, surfaceNetsRelax } from "../surface-nets.wgsl";
struct SurfaceNetsSweep { size: vec3u, parity: u32 }
@group(0) @binding(0) var<uniform> sweep: SurfaceNetsSweep;
@group(0) @binding(1) var<storage, read> flags: array<u32>;
@group(0) @binding(2) var<storage, read> ranks: array<u32>;
@group(0) @binding(3) var<storage, read_write> positions: array<vec4f>;

// Six-connected neighbours always have opposite parity. Each dispatch reads
// only the other colour, so this in-place ordering needs no atomics.
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&flags) || flags[i] == 0u) { return; }
  let p = surfaceNetsCell(i, sweep.size);
  if ((p.x + p.y + p.z) % 2u != sweep.parity) { return; }
  let stride = vec3u(1u, sweep.size.x, sweep.size.x * sweep.size.y);
  var sum = vec3f(0.0);
  var degree = 0u;
  for (var a = 0u; a < 3u; a++) {
    if (p[a] > 0u && flags[i - stride[a]] != 0u) {
      sum += positions[ranks[i - stride[a]]].xyz;
      degree++;
    }
    if (p[a] + 1u < sweep.size[a] && flags[i + stride[a]] != 0u) {
      sum += positions[ranks[i + stride[a]]].xyz;
      degree++;
    }
  }
  positions[ranks[i]] = vec4f(surfaceNetsRelax(p, sum, degree), 1.0);
}
