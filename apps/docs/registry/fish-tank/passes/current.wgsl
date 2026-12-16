import { View, projectTank } from "../tank.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> vertices: array<vec4f>;
@group(0) @binding(2) var<storage, read> field: array<f32>;

fn sampleAt(q: vec3i) -> f32 {
  let p = clamp(q, vec3i(0), vec3i(28,56,20));
  return field[p.x + 29 * p.y + 1653 * p.z];
}
fn outward(p: vec3i) -> vec3f {
  let x = vec3i(1,0,0);
  let y = vec3i(0,1,0);
  let z = vec3i(0,0,1);
  return vec3f(sampleAt(p-x) - sampleAt(p+x), sampleAt(p-y) - sampleAt(p+y), sampleAt(p-z) - sampleAt(p+z));
}
struct Vertex { @builtin(position) clip: vec4f, @location(0) p: vec3f, @location(1) normal: vec3f }
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Vertex {
  let p = vertices[i].xyz * 0.25 + vec3f(1, 0, 0);
  // Each marching-cubes vertex lies on a single grid edge.
  let q = vertices[i].xyz;
  let f = fract(q);
  let normal = mix(outward(vec3i(q)), outward(vec3i(ceil(q))), f.x + f.y + f.z);
  return Vertex(projectTank(p, view), p, normal);
}
@fragment fn fs_main(v: Vertex) -> @location(0) vec4f {
  let n = normalize(v.normal + vec3f(0,0,0.00001));
  let rim = pow(1 - abs(n.z), 2.0);
  let shine = pow(max(dot(n, normalize(vec3f(-0.4, 0.7, 0.7))), 0.0), 12.0);
  let tint = mix(vec3f(0.015,0.23,0.37), vec3f(0.33,0.91,0.95), 0.48 + n.y * 0.48);
  return vec4f(tint * (0.52 + 0.04 * v.p.y) + vec3f(0.7,1,1) * (rim + shine), 1);
}
