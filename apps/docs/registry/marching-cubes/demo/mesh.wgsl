// `orbit` is the page's (yaw, pitch, zoom); (0, 0, 1) is the authored front view the card draws.
struct View { scale: vec2f, orbit: vec3f }
struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) world: vec3f,
  @location(1) bary: vec3f,
  @location(2) seen: vec3f,
}
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> vertices: array<vec4f>;

@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Vertex {
  let p = vertices[i].xyz - vec3f(20, 14, 14);
  // Turn the mesh against the orbit so the view still looks down -z, then scale by zoom.
  let yaw = vec2f(cos(view.orbit.x), sin(view.orbit.x));
  let pitch = vec2f(cos(view.orbit.y), sin(view.orbit.y));
  let turned = vec3f(p.x * yaw.x - p.z * yaw.y, p.y, p.x * yaw.y + p.z * yaw.x);
  let q = vec3f(turned.x, turned.y * pitch.x - turned.z * pitch.y, turned.y * pitch.y + turned.z * pitch.x);
  let clip = vec4f(q.xy * view.scale / view.orbit.z, 0.5 - q.z / 60.0, 1.0);
  let bary = select(vec3f(0), vec3f(1), vec3u(i % 3u) == vec3u(0, 1, 2));
  return Vertex(clip, p, bary, q);
}

@fragment fn fs_main(v: Vertex) -> @location(0) vec4f {
  let n = normalize(cross(dpdy(v.seen), dpdx(v.seen)));
  let light = max(dot(n, normalize(vec3f(-0.6, 0.85, 0.55))), 0.0);
  let tint = mix(vec3f(0.015, 0.48, 0.62), vec3f(0.47, 0.16, 0.91), smoothstep(-12.0, 12.0, v.world.x));
  let rim = pow(1.0 - abs(n.z), 3.0);
  let d = v.bary / max(fwidth(v.bary), vec3f(0.0001));
  let wire = 1.0 - smoothstep(0.1, 0.9, min(d.x, min(d.y, d.z)));
  let base = tint * (0.14 + 0.86 * light) + vec3f(0.4, 0.75, 1) * rim;
  return vec4f(mix(base, vec3f(0.64, 0.9, 1.0), 0.36 * wire), 1.0);
}
