import { floorCell } from "../floor.wgsl";
struct Camera { clip: mat4x4f, eye: vec3f }
struct Ground { albedo: vec3f, grid: u32, coarse: u32 }
@group(0) @binding(0) var<storage, read> ground: array<vec4f>;
@group(0) @binding(1) var<uniform> camera: Camera;
@group(0) @binding(2) var<uniform> settings: Ground;
struct Out { @builtin(position) clip: vec4f, @location(0) at: vec2f }
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Out {
  let p = array<vec2f, 6>(vec2f(-1, -1), vec2f(-1, 1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(1, -1))[i] * 400.0;
  return Out(camera.clip * vec4f(p.x, 0.0, p.y, 1.0), p);
}
// Cubic B-spline over the 4 x 4 nearest cells: smooth between them, and it averages their grain.
fn smoothed(at: vec2f, first: u32, grid: u32) -> vec3f {
  let c = floorCell(at, grid);
  let base = floor(c);
  let t = c - base;
  let w0 = (1.0 - t) * (1.0 - t) * (1.0 - t) / 6.0;
  let w1 = (4.0 - 6.0 * t * t + 3.0 * t * t * t) / 6.0;
  let w3 = t * t * t / 6.0;
  let w = array<vec2f, 4>(w0, w1, 1.0 - w0 - w1 - w3, w3);
  var sum = vec4f(0.0);
  for (var j = 0; j < 4; j++) {
    for (var i = 0; i < 4; i++) {
      let q = vec2u(clamp(vec2i(base) + vec2i(i - 1, j - 1), vec2i(0), vec2i(i32(grid) - 1)));
      let g = ground[first + q.x + q.y * grid];
      sum += vec4f(g.rgb * g.a, g.a) * w[i].x * w[j].y;
    }
  }
  return sum.rgb / max(sum.a, 1e-4);
}
@fragment fn fs_main(in: Out) -> @location(0) vec4f {
  let light = smoothed(in.at, 0u, settings.grid) + smoothed(in.at, settings.grid * settings.grid, settings.coarse);
  return vec4f(settings.albedo * light / 3.14159265, 0.0);
}
