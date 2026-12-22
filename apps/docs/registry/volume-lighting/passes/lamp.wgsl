// The whole glow as one lamp: all of its power, at its brightness-weighted middle, as wide as its spread.
import { VolumeLightingBox, VolumeLamp } from "../volume-lighting.wgsl";
struct Row { power: vec3f, weight: f32, first: f32, second: f32, pad0: f32, pad1: f32 }
@group(0) @binding(0) var<uniform> box: VolumeLightingBox;
@group(0) @binding(1) var<storage, read> rows: array<Row>;
@group(0) @binding(2) var<storage, read_write> lamp: VolumeLamp;
@compute @workgroup_size(1)
fn main() {
  let n = vec3u(box.size);
  let cell = box.extent / box.size;
  var power = vec3f(0.0);
  var weight = 0.0;
  var first = vec3f(0.0);
  var second = 0.0;
  for (var y = 0u; y < n.y; y++) {
    for (var z = 0u; z < n.z; z++) {
      let row = rows[y * n.z + z];
      let at = (vec2f(f32(y), f32(z)) + 0.5) * cell.yz;
      power += row.power;
      weight += row.weight;
      first += vec3f(row.first, row.weight * at);
      second += row.second + row.weight * dot(at, at);
    }
  }
  // Dark gas keeps a harmless lamp without power in the middle of the box.
  var middle = 0.5 * box.extent;
  var spread = 0.0;
  if (weight > 1e-20) {
    middle = first / weight;
    spread = max(second / weight - dot(middle, middle), 0.0);
  }
  lamp = VolumeLamp(box.origin + middle, max(sqrt(spread), 0.5 * length(cell)), power, 0.0);
}
