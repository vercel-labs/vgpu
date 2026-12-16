import { spacing } from "../breakfast.wgsl";
@group(0) @binding(0) var<storage,read> positions: array<vec4f>;
@group(0) @binding(1) var<storage,read_write> field: array<atomic<u32>>;
@compute @workgroup_size(128)
fn cs_main(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let particle = positions[group.x];
  if (particle.w == 0) { return; }
  let p = particle.xyz;
  let center = vec3i(round(p/spacing()));
  // Reconstruct a wider footprint where the liquid is resting on a flat surface.
  let flat = max(1-smoothstep(0.3,1,p.y), (1-smoothstep(0.5,1.3,abs(p.y-6.4)))*(1-smoothstep(7,9,length(p.xz-vec2f(14)))));
  let width = mix(1.03,1.82,flat)+0.23*(1-smoothstep(5,6.5,p.y))*(1-flat);
  let radii = vec3f(width,mix(1.24,0.86,flat),width);
  let span = select(9u,13u,flat>0);
  for (var k = lane; k < span*span*7; k += 128) {
    let q = center+vec3i(i32(k%span),i32(k/span%7),i32(k/(7*span)))-vec3i(i32(span/2),3,i32(span/2));
    let d = (vec3f(q)*spacing()-p)/radii;
    let f = 1-dot(d,d);
    if (f > 0 && all(q>=vec3i(0)) && all(q<vec3i(97,57,97))) {
      atomicAdd(&field[q.x+97*(q.y+57*q.z)],u32(65536*0.9*f*f*f/(width*width)));
    }
  }
}
