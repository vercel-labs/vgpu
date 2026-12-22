// Add up the glow of each row of the box: its power, where along x it sits, and how spread out it is.
import { VolumeLightingBox } from "../volume-lighting.wgsl";
struct Row { power: vec3f, weight: f32, first: f32, second: f32, pad0: f32, pad1: f32 }
@group(0) @binding(0) var<uniform> box: VolumeLightingBox;
@group(0) @binding(1) var medium: texture_3d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var<storage, read_write> rows: array<Row>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = vec3u(box.size);
  if (id.x >= n.y || id.y >= n.z) { return; }
  var row = Row();
  let cell = box.extent / box.size;
  for (var x = 0u; x < n.x; x++) {
    let uv = (vec3f(f32(x), vec2f(id.xy)) + 0.5) / box.size;
    let glow = textureSampleLevel(medium, samp, uv, 0.0).rgb;
    let w = dot(glow, vec3f(0.2126, 0.7152, 0.0722));
    let at = uv.x * box.extent.x;
    row.power += glow;
    row.weight += w;
    row.first += w * at;
    row.second += w * at * at;
  }
  row.power *= cell.x * cell.y * cell.z;
  rows[id.x * n.z + id.y] = row;
}
