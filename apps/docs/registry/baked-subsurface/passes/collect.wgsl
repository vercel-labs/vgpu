// Every frame: averages of the light over patches of the surface, as lists of (source, weight) per patch.
// Small patches average vertices. Each larger one averages the smaller patches inside it, which are ready by
// then: sources from `sources` on are results of this shader. With a detailed mesh the same shader first
// averages its vertices onto the coarse ones.
struct Member { source: u32, weight: f32 }
struct Collect { first: u32, count: u32, sources: u32 }
@group(0) @binding(0) var<storage, read> light: array<vec4f>;
@group(0) @binding(1) var<storage, read> listStart: array<u32>;
@group(0) @binding(2) var<storage, read> members: array<Member>;
@group(0) @binding(3) var<storage, read_write> average: array<vec4f>;
@group(0) @binding(4) var<uniform> collect: Collect;
@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= collect.count) { return; }
  let i = collect.first + id.x;
  var sum = vec3f(0.0);
  for (var k = listStart[i]; k < listStart[i + 1u]; k++) {
    let m = members[k];
    if (m.source < collect.sources) { sum += light[m.source].rgb * m.weight; } else { sum += average[m.source - collect.sources].rgb * m.weight; }
  }
  average[i] = vec4f(sum, 1.0);
}
