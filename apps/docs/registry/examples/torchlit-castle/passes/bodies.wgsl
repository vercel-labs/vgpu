// Before anything is drawn: move every body between two physics snapshots, bound it for the rays, let
// the torches flicker, and list what the camera can see.
import { Body, Frame, Lamp, Pose, lampOf, noise, PINE, TORCH } from "../shared.wgsl";
import { RefitBvhBounds, refitBvhBoxBounds } from "../../../refit-bvh/refit-bvh.wgsl";

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read_write> bodies: array<Body>;
@group(1) @binding(0) var<storage, read> older: array<Pose>;
@group(1) @binding(1) var<storage, read> newer: array<Pose>;
@group(1) @binding(2) var<storage, read_write> previous: array<Pose>;
@group(1) @binding(3) var<storage, read_write> bounds: array<RefitBvhBounds>;
@group(1) @binding(4) var<storage, read_write> lamps: array<Lamp>;

@compute @workgroup_size(64) fn place(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  let a = older[i];
  let b = newer[i];
  var body = bodies[i];
  let before = Pose(vec4f(body.at, 0.0), body.turn);
  body.at = mix(a.at.xyz, b.at.xyz, frame.alpha);
  body.turn = normalize(mix(a.turn, b.turn * select(1.0, -1.0, dot(a.turn, b.turn) < 0.0), frame.alpha));
  if (frame.fresh == 1u) { previous[i] = Pose(vec4f(body.at, 0.0), body.turn); } else { previous[i] = before; }
  if (body.material == TORCH) {
    // A flame wavers a little, and a fast fall nearly blows it out.
    let speed = select(0.0, distance(body.at, before.at.xyz) / frame.dt, frame.dt > 0.0 && frame.fresh == 0u);
    let waver = 0.90 + 0.20 * noise(vec3f(frame.time * 2.3, f32(i) * 7.31, 0.5));
    let lit = smoothstep(0.0, 0.25, frame.warmth - 0.55 * body.tint);
    let wanted = waver * lit * mix(1.0, 0.35, smoothstep(7.0, 22.0, speed));
    body.heat = mix(body.heat, wanted, select(1.0 - exp(-9.0 * frame.dt), 1.0, frame.fresh == 1u));
    lamps[i - frame.torches.x] = lampOf(body);
  }
  bodies[i] = body;
  var box = refitBvhBoxBounds(body.at, body.half, body.turn);
  if (body.round > 0.0) { box = RefitBvhBounds(body.at - body.round, body.at + body.round); }
  if (i == 0u) { box = RefitBvhBounds(vec3f(1.0), vec3f(-1.0)); } // the ground is a plane, and rays meet it without the tree
  bounds[i] = box;
}

@group(2) @binding(0) var<storage, read_write> args: array<atomic<u32>, 30>; // six indirect draws
@group(2) @binding(1) var<storage, read_write> visible: array<u32>;          // six lists of bodies
@compute @workgroup_size(1) fn clearArgs() {
  for (var i = 0u; i < 6u; i++) { atomicStore(&args[i * 5u + 1u], 0u); }
}
@compute @workgroup_size(64) fn cull(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i == 0u || i >= frame.count) { return; }
  let b = bodies[i];
  let r = select(length(b.half), b.round, b.round > 0.0);
  let p = b.at - frame.eye.xyz;
  let z = dot(p, frame.forward.xyz);
  // right and up are as long as the tangents of the half angles, so |x| <= z tx is in view.
  let tx = length(frame.right.xyz);
  let ty = length(frame.up.xyz);
  let x = abs(dot(p, frame.right.xyz)) / tx;
  let y = abs(dot(p, frame.up.xyz)) / ty;
  if (z < -r || x - r * sqrt(1.0 + tx * tx) > z * tx || y - r * sqrt(1.0 + ty * ty) > z * ty) { return; }
  // Stones have rounded edges up close, chamfers further off, and are plain boxes when they are specks.
  let pixels = r * frame.focal / max(z, 0.1);
  let near = select(vec2f(7.0, 64.0), vec2f(14.0, 160.0), frame.low == 1u);
  var list = select(select(5u, 1u, pixels > near.x), 0u, pixels > near.y);
  if (b.round > 0.0) { list = 2u; }
  if (b.material == TORCH) { list = 3u; } else if (b.material == PINE) { list = 4u; }
  visible[list * (arrayLength(&visible) / 6u) + atomicAdd(&args[list * 5u + 1u], 1u)] = i;
}
