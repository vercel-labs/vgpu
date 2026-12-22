// `orbit` is the page's (yaw, pitch, zoom), the same for both panels; (0, 0, 1) is the card's view.
struct Camera { scale: vec2f, shift: vec2f, angle: f32, orbit: vec3f }
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<storage, read> positions: array<vec4f>;
@group(0) @binding(2) var<storage, read> indices: array<u32>;
@group(0) @binding(3) var<storage, read> count: array<u32>;
struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) point: vec3f,
  @location(1) bary: vec3f,
}

@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Vertex {
  var out: Vertex;
  if (i >= count[0]) { return out; }
  let source = (positions[indices[i]].xyz - 16.0) / 16.0;
  let yaw = camera.orbit.x;
  let p = vec3f(cos(yaw)*source.x + sin(yaw)*source.z, source.y, cos(yaw)*source.z - sin(yaw)*source.x);
  let a = camera.angle + camera.orbit.y;
  let q = vec3f(p.x, cos(a)*p.y - sin(a)*p.z, sin(a)*p.y + cos(a)*p.z);
  let v = vec3f(0.8*q.x - 0.6*q.y, 0.6*q.x + 0.8*q.y, q.z);
  out.clip = vec4f(camera.shift + camera.scale*v.xy/camera.orbit.z, 0.5 - 0.45*v.z, 1.0);
  out.point = v;
  out.bary[i%3u] = 1.0;
  return out;
}

@fragment fn fs_main(in: Vertex) -> @location(0) vec4f {
  let n = normalize(cross(dpdy(in.point), dpdx(in.point)));
  let light = max(0.0, dot(n, normalize(vec3f(-0.5, 0.7, 0.6))));
  let rim = pow(1.0 - abs(n.z), 3.0);
  let dist = in.bary / max(fwidth(in.bary), vec3f(0.00001));
  let wire = smoothstep(0.0, 1.0, min(min(dist.x, dist.y), dist.z));
  let jade = vec3f(0.013,0.095,0.13) + vec3f(0.16,0.70,0.58)*light;
  let highlight = pow(max(0.0,dot(n,normalize(vec3f(-0.3,0.3,1.0)))), 24.0);
  return vec4f((jade + 0.48*highlight + rim*vec3f(0.12,0.37,0.55))*(0.35+0.65*wire),1.0);
}
