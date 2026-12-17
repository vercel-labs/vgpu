import { nishitaEarth, nishitaSingleScatter } from "../nishita-single-scatter.wgsl";
struct Camera { size: vec2f, time: f32, _pad: f32 }
@group(0) @binding(0) var<uniform> camera: Camera;

// Orthographic crop across the limb. Only air emits light in this view.
@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = (frag.xy - 0.5 * camera.size) / camera.size.y;
  let air = nishitaEarth();
  let origin = vec3f(uv.x * 780.0, air.ground + 98.0 - (uv.y - 0.22 * uv.x) * 780.0, 4000.0);
  let sun = normalize(vec3f(0.42, 0.012 + 0.14 * sin(camera.time * 0.32), -1.0));
  let light = nishitaSingleScatter(origin, vec3f(0, 0, -1), sun, air, 32u, 16u);
  return vec4f(1.0 - exp(-12.0 * light), 1.0);
}
