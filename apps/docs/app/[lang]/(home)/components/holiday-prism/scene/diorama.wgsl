// Puts the finished winter picture inside the prism. It is drawn into the
// backdrop on a plane within the glass, cut to the prism's triangle, so the
// real glass passes that follow refract and reflect over it like anything else
// behind the prism.

import { srgbToLinear3 } from "@vgpu/wgsl-std/color";

struct Diorama {
  viewProjection: mat4x4f,
  // The prism's triangle in world units: apex, bottom left, bottom right.
  prismA: vec2f,
  prismB: vec2f,
  prismC: vec2f,
  // Where those three corners fall in the winter picture, in UV.
  pictureA: vec2f,
  pictureB: vec2f,
  pictureC: vec2f,
  // Depth of the plane the picture sits on.
  planeZ: f32,
  // The prism mesh rounds its corners by this much; the picture follows it.
  cornerRadius: f32,
}

@group(0) @binding(0) var<uniform> diorama: Diorama;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var pictureSampler: sampler;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) world: vec2f,
}

@vertex
fn vs_main(@builtin(vertex_index) index: u32) -> VertexOut {
  let corners = array<vec2f, 6>(
    vec2f(0.0, 1.0), vec2f(1.0, 1.0), vec2f(1.0, 0.0),
    vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(0.0, 0.0),
  );
  let low = min(diorama.prismA, min(diorama.prismB, diorama.prismC));
  let high = max(diorama.prismA, max(diorama.prismB, diorama.prismC));
  let world = mix(low, high, corners[index]);
  var out: VertexOut;
  out.position = diorama.viewProjection * vec4f(world, diorama.planeZ, 1.0);
  out.world = world;
  return out;
}

fn cross2(a: vec2f, b: vec2f) -> f32 {
  return a.x * b.y - a.y * b.x;
}

fn edgeDistance(point: vec2f, start: vec2f, finish: vec2f) -> f32 {
  let edge = finish - start;
  return abs(cross2(edge, point - start)) / length(edge);
}

// Signed distance to a triangle, negative inside.
fn triangleDistance(point: vec2f, a: vec2f, b: vec2f, c: vec2f) -> f32 {
  let ab = b - a;
  let bc = c - b;
  let ca = a - c;
  let pa = point - a;
  let pb = point - b;
  let pc = point - c;
  let toAb = pa - ab * clamp(dot(pa, ab) / dot(ab, ab), 0.0, 1.0);
  let toBc = pb - bc * clamp(dot(pb, bc) / dot(bc, bc), 0.0, 1.0);
  let toCa = pc - ca * clamp(dot(pc, ca) / dot(ca, ca), 0.0, 1.0);
  let winding = sign(cross2(ab, ca));
  let inside = min(
    winding * cross2(pa, ab),
    min(winding * cross2(pb, bc), winding * cross2(pc, ca)),
  );
  let nearest = sqrt(min(dot(toAb, toAb), min(dot(toBc, toBc), dot(toCa, toCa))));
  return select(nearest, -nearest, inside > 0.0);
}

// The presentation pass tone maps everything with ACES. The picture is already
// graded, so it goes in as the light that ACES will turn back into it.
fn beforeAces(display: vec3f) -> vec3f {
  let y = clamp(display, vec3f(0.0), vec3f(0.995));
  let a = 2.43 * y - 2.51;
  let b = 0.59 * y - 0.03;
  let c = 0.14 * y;
  return (-b - sqrt(max(b * b - 4.0 * a * c, vec3f(0.0)))) / (2.0 * a);
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4f {
  let area = cross2(diorama.prismB - diorama.prismA, diorama.prismC - diorama.prismA);
  let weightB = cross2(in.world - diorama.prismA, diorama.prismC - diorama.prismA) / area;
  let weightC = cross2(diorama.prismB - diorama.prismA, in.world - diorama.prismA) / area;
  let weightA = 1.0 - weightB - weightC;
  // Cut to the prism's own outline: its triangle pulled in by the corner
  // radius, then grown back out by it, which rounds the three corners.
  let center = (diorama.prismA + diorama.prismB + diorama.prismC) / 3.0;
  let inradius = edgeDistance(center, diorama.prismA, diorama.prismB);
  let inset = 1.0 - diorama.cornerRadius / inradius;
  let outline = triangleDistance(
    in.world,
    mix(center, diorama.prismA, inset),
    mix(center, diorama.prismB, inset),
    mix(center, diorama.prismC, inset),
  );
  if (outline > diorama.cornerRadius) {
    discard;
  }
  let uv = diorama.pictureA * weightA + diorama.pictureB * weightB + diorama.pictureC * weightC;
  let display = textureSampleLevel(picture, pictureSampler, uv, 0.0).rgb;
  return vec4f(beforeAces(srgbToLinear3(display)), 1.0);
}
