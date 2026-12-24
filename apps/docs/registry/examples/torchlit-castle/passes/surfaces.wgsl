// Everything solid, into a G-buffer. Stones share a rounded box: a corner and a normal per vertex, so
// a ball is a box that is all bevel.
import {
  Body, Frame, Pose, albedo, noise, rotate, unrotate, BALL, GRASS, GROUND, MISTY, PINE, SLAB, STONE, TIMBER, TORCH,
} from "../shared.wgsl";
import { pcgHash } from "../../../pcg-hash/pcg-hash.wgsl";

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> bodies: array<Body>;
@group(0) @binding(2) var<storage, read> previous: array<Pose>;
@group(0) @binding(3) var<storage, read> visible: array<u32>;
@group(0) @binding(4) var<storage, read> tufts: array<vec4f>; // position, size
@group(0) @binding(5) var grain: texture_3d<f32>;             // clouds of detail and their slope, baked by air.wgsl
@group(0) @binding(6) var tiled: sampler;
override LIST: u32 = 0u;

struct Surface {
  @builtin(position) clip: vec4f,
  @location(0) normal: vec3f,
  @location(1) local: vec3f,
  @location(2) now: vec3f,
  @location(3) then: vec3f,
  @location(4) edge: vec3f,
  @location(5) @interpolate(flat, either) body: u32,
}
struct GBuffer {
  @location(0) base: vec4f,    // square root of the colour, material / 8
  @location(1) normal: vec4f,  // in the world, and how hot it glows
  @location(2) motion: vec2f,  // where it was in the picture, minus where it is
}
fn gbuffer(color: vec3f, material: f32, normal: vec3f, heat: f32, in: Surface) -> GBuffer {
  let motion = (in.then.xy / in.then.z - in.now.xy / in.now.z) * vec2f(0.5, -0.5);
  return GBuffer(vec4f(sqrt(color), (material + 0.5) / 8.0), vec4f(normal, heat), motion);
}
fn project(world: vec3f) -> vec4f {
  let clip = frame.viewProj * vec4f(world, 1.0);
  return clip + vec4f(frame.jitter * clip.w, 0.0, 0.0);
}

// How far each corner of a stone is worn in, along each axis: up to 3 cm, most of it front to back.
fn dent(body: u32, corner: vec3f) -> vec3f {
  let s = pcgHash(body * 8u + u32(dot(step(vec3f(0.0), corner), vec3f(1.0, 2.0, 4.0))));
  return vec3f(vec3u(s, s >> 10u, s >> 20u) & vec3u(1023u)) / 1023.0 * vec3f(0.016, 0.016, 0.034);
}
// Faces tilt with the corners that carry them. Each axis of the normal turns with its own face.
fn tilted(body: u32, corner: vec3f, normal: vec3f, half: vec3f) -> vec3f {
  let own = dent(body, corner);
  let dx = (own - dent(body, corner * vec3f(-1.0, 1.0, 1.0))) * corner.x / (2.0 * half.x);
  let dy = (own - dent(body, corner * vec3f(1.0, -1.0, 1.0))) * corner.y / (2.0 * half.y);
  let dz = (own - dent(body, corner * vec3f(1.0, 1.0, -1.0))) * corner.z / (2.0 * half.z);
  let n = abs(normal);
  return normal + vec3f(n.y * dx.y + n.z * dx.z, n.x * dy.x + n.z * dy.z, n.x * dz.x + n.y * dz.y);
}

@vertex fn bodyVertex(@builtin(instance_index) instance: u32, @location(0) corner: vec3f, @location(1) normal: vec3f) -> Surface {
  let i = visible[LIST * (arrayLength(&visible) / 6u) + instance];
  let b = bodies[i];
  let bevel = select(b.bevel, 0.0, LIST == 5u);
  var local = corner * (b.half - bevel) + normal * bevel;
  var facing = normal;
  if (b.material == STONE) {
    let worn = max(1.0, bevel / 0.09); // boulders far more so
    local -= corner * dent(i, corner) * worn * worn;
    facing = tilted(i, corner, normal, b.half / (worn * worn));
  }
  if (b.round < 0.0 && corner.z > 0.0) {
    local.z += b.round * (local.y + b.half.y);
    facing.y -= b.round * normal.z;
  }
  let past = previous[i];
  var out: Surface;
  let world = b.at + rotate(b.turn, local);
  out.clip = project(world);
  out.normal = rotate(b.turn, normalize(facing));
  out.local = local;
  out.now = (frame.viewProj * vec4f(world, 1.0)).xyw;
  out.then = (frame.prevViewProj * vec4f(past.at.xyz + rotate(past.turn, local), 1.0)).xyw;
  out.body = i;
  out.edge = max(b.half - abs(local), vec3f(0.0));
  return out;
}

fn cloud(p: vec3f) -> f32 { return textureSampleLevel(grain, tiled, p / 6.0, 0.0).x; }
fn bump(p: vec3f, scale: f32, depth: f32) -> vec3f { return (textureSampleLevel(grain, tiled, p * scale / 6.0, 0.0).yzw - 0.5) * (1.4 * depth * scale); }

// Grass seen from above: mottled turf, dry patches, tufts that catch the light.
struct Turf { color: vec3f, lean: vec3f }
fn meadow(p: vec2f, z: f32) -> Turf {
  let fine = 1.0 / (1.0 + z * z * 0.0006);
  let broad = cloud(vec3f(p.x * 0.55, 1.3, p.y * 0.55));
  let tuft = textureSampleLevel(grain, tiled, vec3f(p.x * 5.5, 4.1, p.y * 5.5) / 6.0, 0.0);
  let blade = noise(vec3f(p.x * 26.0, 2.0, p.y * 26.0));
  var color = mix(vec3f(0.058, 0.082, 0.024), vec3f(0.160, 0.172, 0.052), smoothstep(0.30, 0.68, 0.55 * broad + 0.45 * tuft.x));
  color = mix(color, vec3f(0.200, 0.158, 0.072), 0.55 * smoothstep(0.58, 0.72, cloud(vec3f(p.x * 0.31, 9.0, p.y * 0.31))));
  color *= mix(1.0, 0.55 + 0.9 * blade, fine);
  let slope = tuft.yw - 0.5;
  return Turf(color, vec3f(-slope.x, 0.0, -slope.y) * mix(0.9, 2.2, fine));
}

@fragment fn bodyFragment(in: Surface) -> GBuffer {
  let b = bodies[in.body];
  let q = b.turn;
  let tint = fract(b.tint);
  let p = in.local + vec3f(tint * 91.0, tint * 47.0, tint * 13.0);
  let near = 1.0 / (1.0 + 0.0005 * in.now.z * in.now.z);
  var color = albedo(b.material, tint);
  var n = normalize(in.normal);
  var heat = 0.0;
  if (b.material == STONE || b.material == SLAB) {
    let e = in.edge;
    let toEdge = e.x + e.y + e.z - min(e.x, min(e.y, e.z)) - max(e.x, max(e.y, e.z)); // the middle one
    color *= 0.66 + 0.46 * cloud(p * 1.9) + 0.34 * cloud(p * 7.0);
    // Edges are knocked pale and round, more in some places than others.
    let worn = 1.0 - smoothstep(0.012, 0.05 + 0.10 * cloud(p * 5.0), toEdge);
    color = mix(color, color * 1.55 + 0.035, worn * mix(0.35, 0.75, near));
    if (frame.low == 0u && fract(tint * 11.7) > 0.86) { // a hairline crack in one stone out of seven
      let crack = 1.0 - smoothstep(0.002, 0.012, abs(cloud(p * vec3f(0.8, 1.5, 1.1) + 31.0) - 0.5));
      color *= 1.0 - 0.45 * crack * near;
    }
    // Moss grows from the bed joints and lies on the tops.
    let moss = floor(b.tint) / 7.0;
    let up = saturate(in.local.y / b.half.y) * 0.18 + 0.42 * saturate(unrotate(q, in.normal).y);
    let grown = smoothstep(0.60, 0.78, 0.62 * cloud(p * 3.3 + 5.0) + 0.46 * moss + up * step(0.1, moss));
    color = mix(color, mix(vec3f(0.062, 0.082, 0.020), vec3f(0.150, 0.165, 0.045), smoothstep(0.3, 0.7, cloud(p * 13.0))), grown * 0.85);
    var d = bump(p, 3.4, 0.030);
    if (frame.low == 0u) { d += bump(p, 15.0, 0.011 * near) + grown * bump(p, 34.0, 0.010 * near); }
    let own = unrotate(q, n);
    n = normalize(n - rotate(q, d - own * dot(d, own)));
  } else if (b.material == GRASS) { // the terrace: turf on top, earth on its sides
    let world = b.at + rotate(q, in.local);
    let turf = meadow(world.xz, in.now.z);
    let top = smoothstep(0.6, 0.85, n.y + 0.25 * (cloud(world * 1.7) - 0.5));
    color = mix(vec3f(0.115, 0.092, 0.078) * (0.6 + 0.8 * cloud(world * 2.1)), turf.color, top);
    n = normalize(n + turf.lean * top - rotate(q, bump(p, 3.0, 0.05)) * (1.0 - top));
  } else if (b.material == TIMBER) { // planks: long grain and knots
    let long = in.local.zxy;
    color *= 0.45 + 1.1 * cloud(vec3f(long.x * 1.1, long.yz * 17.0) + tint * 40.0);
    color *= 1.0 - 0.35 * smoothstep(0.62, 0.74, cloud(vec3f(long.x * 2.0, long.yz * 6.0) + tint * 17.0));
    n = normalize(n - rotate(q, bump(p, 9.0, 0.018 * near)));
  } else if (b.material == PINE) { // needles in clumps: dark inside, olive at the tips
    let h = in.local.y / b.half.y * 0.5 + 0.5;
    let out = length(in.local.xz) / b.half.x / 2.6;
    let trunk = (1.0 - smoothstep(0.36, 0.42, out * 2.6)) * (1.0 - smoothstep(0.10, 0.16, h));
    let needle = noise(in.local * vec3f(38.0, 9.0, 38.0));
    color *= (0.40 + 0.95 * cloud(in.local * 2.6 + tint * 30.0)) * mix(1.0, 0.65 + 0.7 * needle, near) * mix(0.55, 1.35, smoothstep(0.15, 0.95, out + 0.45 * h));
    color = mix(color, vec3f(0.075, 0.048, 0.033), trunk);
    n = normalize(n + 0.35 * vec3f(0.0, 1.0, 0.0) * (1.0 - trunk) - rotate(q, bump(p, 7.0, 0.05)));
  } else if (b.material == TORCH) { // from the foot up: iron, a tarred shaft, an iron cup, and a pitch head that burns
    let y = in.local.y / b.half.y;
    let iron = max(1.0 - smoothstep(-0.84, -0.80, y), smoothstep(0.30, 0.33, y) * (1.0 - smoothstep(0.56, 0.59, y)));
    let head = smoothstep(0.56, 0.62, y);
    let strands = noise(vec3f(p.x * 70.0, p.y * 6.0, p.z * 70.0));
    color = mix(color * (0.55 + 0.9 * strands), vec3f(0.030, 0.031, 0.035), iron);
    color = mix(color, vec3f(0.020, 0.016, 0.014), head);
    heat = b.heat * head * (0.45 + 0.50 * smoothstep(0.35, 0.75, noise(p * 26.0 - vec3f(0.0, frame.time * 0.6, 0.0))));
    n = normalize(n - rotate(q, bump(p, 22.0, 0.012 * near)));
  }
  return gbuffer(color, b.material, n, heat, in);
}

@vertex fn groundVertex(@builtin(vertex_index) i: u32) -> Surface {
  let corner = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, 1), vec2f(1, -1), vec2f(-1, -1), vec2f(-1, 1), vec2f(1, 1))[i];
  let world = vec3f(corner.x * 900.0, 0.0, corner.y * 900.0);
  var out: Surface;
  out.clip = project(world);
  out.normal = vec3f(0.0, 1.0, 0.0);
  out.local = world;
  out.now = (frame.viewProj * vec4f(world, 1.0)).xyw;
  out.then = (frame.prevViewProj * vec4f(world, 1.0)).xyw;
  return out;
}
@fragment fn groundFragment(in: Surface) -> GBuffer {
  let p = in.local.xz;
  if (dot(p, p) > MISTY) { return gbuffer(vec3f(0.0), GROUND, vec3f(0.0, 1.0, 0.0), 0.0, in); }
  let turf = meadow(p, in.now.z);
  let bare = smoothstep(0.52, 0.70, cloud(vec3f(p.x * 0.42, 3.0, p.y * 0.42)) + 0.18 * smoothstep(24.0, 32.0, length(p)));
  return gbuffer(mix(turf.color, vec3f(0.105, 0.092, 0.082), bare * 0.8), GROUND, normalize(vec3f(0.0, 1.0, 0.0) + turf.lean * (1.0 - 0.6 * bare)), 0.0, in);
}

// A tuft of grass: five blades, each bent over at the tip and swaying a little.
@vertex fn bladeVertex(@builtin(instance_index) instance: u32, @builtin(vertex_index) index: u32) -> Surface {
  let tuft = tufts[instance];
  let id = f32(instance * 5u + index / 9u);
  let own = fract(vec3f(id) * vec3f(0.7548777, 0.5698403, 0.4245)); // evenly spread, not random
  let at = array<vec2f, 9>(vec2f(-1, 0), vec2f(1, 0), vec2f(0.7, 0.5), vec2f(-1, 0), vec2f(0.7, 0.5), vec2f(-0.7, 0.5), vec2f(-0.7, 0.5), vec2f(0.7, 0.5), vec2f(0, 1))[index % 9u];
  let angle = own.x * 6.2832;
  let toward = vec3f(cos(angle), 0.0, sin(angle));
  let across = vec3f(-toward.z, 0.0, toward.x);
  let tall = tuft.w * mix(0.34, 0.68, own.y);
  let root = tuft.xyz + toward * 0.10 * tuft.w * own.z;
  let sway = 0.10 * sin(vec2f(frame.time, frame.time - frame.dt) * 1.7 + root.x * 0.6 + own.x * 2.0);
  let bend = at.y * at.y * tall * (mix(0.25, 0.85, own.z) + sway);
  let base = root + across * at.x * 0.034 * tuft.w + vec3f(0.0, at.y * tall * mix(1.0, 0.82, own.z), 0.0);
  let world = base + toward * bend.x;
  var out: Surface;
  out.clip = project(world);
  out.normal = normalize(vec3f(0.0, 1.0, 0.0) + toward * 0.45 + across * at.x * 0.3);
  out.local = vec3f(at.y, own.y, own.z);
  out.now = (frame.viewProj * vec4f(world, 1.0)).xyw;
  out.then = (frame.prevViewProj * vec4f(base + toward * bend.y, 1.0)).xyw;
  out.edge = world;
  return out;
}
@fragment fn bladeFragment(in: Surface) -> GBuffer {
  let blade = mix(vec3f(0.105, 0.135, 0.036), vec3f(0.230, 0.180, 0.070), step(0.80, in.local.y));
  return gbuffer(mix(meadow(in.edge.xz, in.now.z).color, blade, 0.55) * mix(0.45, 1.45, in.local.x), GRASS, normalize(in.normal), 0.0, in);
}
