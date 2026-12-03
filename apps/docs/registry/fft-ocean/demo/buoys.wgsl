// Demo entry shader: small bright cubes, each centred on a point of the sea that the CPU reader
// (`createFftOceanReader`) found: (x, heightAt(x, z, t), z). Unlit; output is linear RGB, for an
// sRGB target. It shares the output target and its depth buffer with `surface.wgsl`, so draw it after
// the sea in a pass with `clear: false`.
//
// Draw 36 vertices with 26 instances (a 5 x 5 grid and one more), no vertex buffers, cull "none".
const MARKERS: u32 = 26u;
const COLOR: vec3f = vec3f(1.0, 0.62, 0.05);

struct BuoyUniforms {
  // Column-major projection * view, clip space with z in [0, 1] (WebGPU).
  viewProjection: mat4x4f,
  // xyz: centre of the marker in world space, metres; w: half the side of the cube.
  markers: array<vec4f, 26>,
}

@group(0) @binding(0) var<uniform> buoys: BuoyUniforms;

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) shade: f32,
}

@vertex
fn vs_main(@builtin(vertex_index) vi: u32, @builtin(instance_index) instance: u32) -> VertexOut {
  let marker = buoys.markers[min(instance, MARKERS - 1u)];
  // Six faces of two triangles: face = axis * 2 + side.
  let face = vi / 6u;
  let corner = vi % 6u;
  let axis = face / 2u;
  let side = f32(face % 2u) * 2.0 - 1.0;
  var quad = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0),
  );
  let q = quad[corner];
  var offset = vec3f(0.0);
  if (axis == 0u) { offset = vec3f(side, q.x, q.y); }
  else if (axis == 1u) { offset = vec3f(q.x, side, q.y); }
  else { offset = vec3f(q.x, q.y, side); }

  var out: VertexOut;
  out.clip = buoys.viewProjection * vec4f(marker.xyz + offset * marker.w, 1.0);
  // The top face is brightest, so the markers read as solid shapes.
  out.shade = select(0.7, 1.0, axis == 1u && side > 0.0);
  return out;
}

@fragment
fn fs_main(@location(0) shade: f32) -> @location(0) vec4f {
  return vec4f(COLOR * shade, 1.0);
}
