import { View, projectTank } from "../tank.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> positions: array<vec4f>;
@group(0) @binding(2) var<storage, read> velocities: array<vec4f>;
struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) info: vec3f,
}
@vertex fn vs_main(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Vertex {
  let p = positions[i].xyz;
  let velocity = velocities[i].xy;
  let dir = normalize(velocity + vec2f(0.0001,0));
  let up = vec2f(-dir.y, dir.x) * select(-1.0, 1.0, dir.x >= 0);
  let uv = array(vec2f(-1.8,-1),vec2f(1,-1),vec2f(1,1),vec2f(-1.8,-1),vec2f(1,1),vec2f(-1.8,1))[v];
  let seed = fract(f32(i) * 0.618);
  let size = (0.37 + 0.13 * p.z) * (0.72 + 0.55 * seed);
  let world = p + vec3f((uv.x * dir + uv.y * up) * size, 0);
  return Vertex(projectTank(world, view), uv, vec3f(seed, p.z, sin(view.time * 9 + 42 * seed)));
}
@fragment fn fs_main(v: Vertex) -> @location(0) vec4f {
  let x = v.uv.x;
  let y = v.uv.y + 0.11 * v.info.z * max(-x, 0.0) * max(-x, 0.0);
  let p = vec2f(x,y);
  let seed = v.info.x;
  let body = length(vec2f(x, y * (1.95 - 0.63 * x))) - 0.89;
  let tail = max(abs(y) - 0.68 * (-x - 0.62), -x - 1.23 - 0.82 * abs(y));
  let dorsal = length(vec2f((x + 0.22 + y * 0.37) * 1.8, (y - 0.26) * 2.5)) - 1;
  let ink = vec3f(0.12,0.055,0.095);
  let gold = mix(vec3f(1,0.23,0.045),vec3f(1,0.69,0.08),seed);
  let stripe = sin(10 * x + 2 * y + 6 * seed + sin(9 * y) * 0.48);
  let pattern = mix(gold,vec3f(1,0.95,0.77),smoothstep(0.4,0.56,stripe) * (1 - smoothstep(0.24,0.45,x)));
  let edge = min(body, min(tail,dorsal));
  if (edge > 0) { discard; }
  var c = gold * (0.75 + 0.24 * sin(43 * atan2(y, -x - 0.61)));
  if (body < 0) {
    c = pattern * (0.88 + 0.35 * y) + 0.22 * smoothstep(0.08,0.35,y);
    c = mix(c,vec3f(1,0.88,0.5),0.57 * smoothstep(0.18,0.44,-y));
    let fin = length(vec2f(x + 0.14 - y, 2.1 * (y + 0.13)));
    c = mix(c, gold * 0.78, 1 - smoothstep(0.24,0.28,fin));
    let eye = length(p - vec2f(0.55,0.09));
    c = mix(c,vec3f(1,0.92,0.6),1 - smoothstep(0.14,0.16,eye));
    c = mix(c,ink,1 - smoothstep(0.09,0.12,eye));
    c += 1 - smoothstep(0.02,0.05,length(p - vec2f(0.58,0.13)));
  }
  return vec4f(mix(vec3f(0,0.48,0.56), c, smoothstep(-1.6,4.1,v.info.y)), 1);
}
