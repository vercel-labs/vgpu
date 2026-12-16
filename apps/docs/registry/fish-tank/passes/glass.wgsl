import { View } from "../tank.wgsl";
@group(0) @binding(0) var<uniform> view: View;
struct Vertex { @builtin(position) clip: vec4f, @location(0) p: vec2f }
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Vertex {
  let xy = array(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3))[i];
  return Vertex(vec4f(xy, 0.99, 1), xy / view.scale + vec2f(12 + view.pan,7));
}
fn hash(p: vec2f) -> f32 {
  let q = fract(p * vec2f(0.1031, 0.11369));
  let r = q + dot(q, q.yx + 19.19);
  return fract(r.x * r.y);
}
@fragment fn fs_main(v: Vertex) -> @location(0) vec4f {
  let p = v.p;
  let t = view.time * 0.42;
  let h = saturate(p.y / 14);
  let x = p.x + 0.46 * p.y;
  let rays = 0.5 + 0.2 * sin(x * 2 + t) + 0.16 * sin(5.2 * x - t) + 0.14 * sin(0.7 * x + t);
  let light = exp(-0.011 * (x - 14) * (x - 14)) * h;
  var c = vec3f(0.01,0.055,0.115) + vec3f(0.01,0.32,0.37) * h;
  c += vec3f(0.3,0.66,0.56) * light * (0.48 + rays * h);
  // Staggered ribbons of eelgrass, tallest against the tank walls.
  for (var i = 0; i < 5; i++) {
    let layer = f32(i);
    let u = p.x + 8.3 * layer + 0.42 * sin(p.y * 0.84 + layer * 4 + t) + p.y * (0.12 * layer - 0.24);
    let seed = hash(vec2f(floor(u), layer));
    let height = (1.1 + 3.8 * seed + 6 * smoothstep(6, 13, abs(p.x - 12))) * (1 - layer * 0.115);
    let f = saturate(p.y / height);
    let d = fract(u) - 0.5;
    let width = (0.07 + 0.19 * seed) * sqrt(1 - f);
    let blade = vec3f(0.01,0.25,0.26) * (1 - layer * 0.19) * (0.7 + 0.5 * f + 0.25 * sign(d));
    c = mix(c, blade, (1 - smoothstep(width, width + 0.02, abs(d))) * (1 - smoothstep(0.97, 1, f)));
  }
  // Air pearls and drifting particles.
  for (var i = 1; i <= 3; i++) {
    let q = (p - vec2f(0.1 * sin(p.y + t), t * f32(i))) * f32(i);
    let a = hash(floor(q));
    let b = hash(floor(q) + 36.5);
    let d = length(fract(q) - (0.18 + 0.64 * vec2f(a,b)));
    let r = 0.015 + 0.09 * pow(a, 12.0);
    c += vec3f(0.6,1,1) * (1 - smoothstep(0.0, 0.024, abs(d - r))) * b * b * 0.66;
  }
  return vec4f(c, 1);
}
