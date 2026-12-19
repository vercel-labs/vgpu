import { BezierBladeCurve, bezierBladeWind, bezierBladeOrientationVisible, bezierBladeFrustumVisible, bezierBladeDistanceVisible, bezierBladePoint } from "../bezier-blade-grass.wgsl";

struct Step { vp: mat4x4f, eye: vec3f, time: f32, dt: f32, wind: f32, range: f32, lod: f32,
  direction: vec2f, stiffness: f32, tolerance: f32, steps: u32,
}
@group(0) @binding(0) var<uniform> stepData: Step;
@group(0) @binding(1) var<storage, read_write> blades: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> visible: array<u32>;
@group(0) @binding(3) var<storage, read_write> args: array<atomic<u32>>;

@compute @workgroup_size(128)
fn simulate(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x * 3u;
  if (i >= arrayLength(&blades)) { return; }
  let root = blades[i];
  let old = blades[i+1u];
  let shape = blades[i+2u];
  let axis = vec3f(old.w, 0, shape.y);
  // Rotate the travelling wave and its lateral flutter together in the XZ plane.
  let along = stepData.direction;
  let across = vec2f(-along.y, along.x);
  let p = vec2f(dot(root.xz, along), dot(root.xz, across));
  var curve = BezierBladeCurve(vec3f(0, shape.x, 0), old.xyz);
  for (var k = 0u; k < stepData.steps; k++) {
    let time = stepData.time + f32(k + 1u) * stepData.dt;
    let phase = p.x * 1.9 + p.y * 0.84 - time * 3.6;
    let gust = 0.58 + 0.48 * sin(phase + sin(p.y * 2.1)) + 0.15 * sin(phase * 3.2 + p.y);
    let wave = along * gust + across * (0.16 * sin(phase * 1.7));
    let wind = vec3f(wave.x, 0, wave.y) * (root.w * stepData.wind * 3.0);
    // Slope is horizontal run per unit rise. Gravity favours lean; the
    // implicit spring remains dissipative even for a very stiff blade.
    let slope = curve.tip.xz / curve.tip.y;
    let drag = bezierBladeWind(curve.tip, root.w, wind) / root.w;
    let drive = 0.25 * vec2f(axis.z, -axis.x) + drag.xz + normalize(curve.tip).xz;
    let lean = (slope + stepData.dt * drive) / (1.0 + stepData.dt * stepData.stiffness);

    // (lean.x, 1, lean.y) always points up. Solve the chord length for
    // this shape before constructing either point of the quadratic.
    let direction = normalize(vec3f(lean.x, 1, lean.y));
    let middle = vec3f(0, max(0.05, 1.0 - length(direction.xz)), 0);
    let chord = 3.0 * root.w / (2.0 + middle.y + length(direction - middle));
    curve = BezierBladeCurve(chord * middle, chord * direction);
  }
  blades[i+1u] = vec4f(curve.tip, old.w);
  blades[i+2u] = vec4f(curve.middle.y, shape.yzw);

  let delta = stepData.eye - root.xyz;
  let d = length(delta.xz);
  if (!bezierBladeDistanceVisible(d, stepData.range, f32(id.x % 32u) / 32.0)) { return; }
  if (!bezierBladeOrientationVisible(delta / max(0.0001, length(delta)), axis)) { return; }
  let base = stepData.vp * vec4f(root.xyz, 1);
  let mid = bezierBladePoint(curve.middle, curve.tip, 0.5);
  if (!bezierBladeFrustumVisible(base, base + stepData.vp * vec4f(mid, 0), base + stepData.vp * vec4f(curve.tip, 0), stepData.tolerance)) { return; }
  let bucket = select(0u, 1u, d >= stepData.lod);
  let slot = atomicAdd(&args[bucket * 4u + 1u], 1u);
  visible[bucket * (arrayLength(&visible) / 2u) + slot] = i;
}
