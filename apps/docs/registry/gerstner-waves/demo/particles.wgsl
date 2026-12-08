// Demo entry shader: a 256 x 256 grid of particles spanning 40 m x 40 m, displaced by the
// Gerstner primitive and coloured by height. Draw 6 vertices x 65536 instances, no vertex buffers.
// Instances run from the far row (z = -20) to the near row (z = +20), so with the fixed camera
// at +z the draw order is back to front and no depth buffer is needed.
// The fragment returns linear RGB; the target must encode it as sRGB.
import { GerstnerWaves, gerstnerDisplacement } from "../gerstner.wgsl";

const GRID: u32 = 256u;
const EXTENT: f32 = 40.0;
const GERSTNER_TAU: f32 = 6.283185307179586;

struct ParticleUniforms {
  // Column-major projection * view, clip space with z in [0, 1] (WebGPU).
  viewProjection: mat4x4f,
  // Seconds.
  time: f32,
  // Particle diameter in metres (world space, camera-facing).
  pointSize: f32,
}

@group(0) @binding(0) var<uniform> waves: GerstnerWaves;
@group(0) @binding(1) var<uniform> particles: ParticleUniforms;

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) corner: vec2f,
  @location(1) color: vec3f,
}

fn maxHeight() -> f32 {
  var total = 0.0;
  let count = min(waves.count, 8u);
  for (var i = 0u; i < count; i++) {
    total += waves.waves[i].steepness * waves.waves[i].wavelength / GERSTNER_TAU;
  }
  return max(total, 1e-4);
}

@vertex
fn vs_main(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> VertexOut {
  let cell = vec2f(f32(instance % GRID), f32(instance / GRID));
  let p0 = (cell / f32(GRID - 1u) - 0.5) * EXTENT;
  let world = vec3f(p0.x, 0.0, p0.y) + gerstnerDisplacement(waves, p0, particles.time);

  // Camera right and up in world space: rows 0 and 1 of the view-projection's 3x3 block are the
  // view's right/up axes scaled by the projection (symmetric perspective frustum).
  let vp = particles.viewProjection;
  let right = normalize(vec3f(vp[0].x, vp[1].x, vp[2].x));
  let up = normalize(vec3f(vp[0].y, vp[1].y, vp[2].y));

  var corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0),
    vec2f(-1.0, -1.0), vec2f(1.0, 1.0), vec2f(-1.0, 1.0),
  );
  let corner = corners[vertex % 6u];
  let radius = 0.5 * particles.pointSize;
  let position = world + (right * corner.x + up * corner.y) * radius;

  let h = clamp(0.5 + 0.5 * world.y / maxHeight(), 0.0, 1.0);
  let trough = vec3f(0.004, 0.035, 0.11);
  let crest = vec3f(0.55, 0.85, 1.0);
  let color = mix(trough, crest, h * h);

  return VertexOut(vp * vec4f(position, 1.0), corner, color);
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4f {
  if (dot(in.corner, in.corner) > 1.0) {
    discard;
  }
  return vec4f(in.color, 1.0);
}
