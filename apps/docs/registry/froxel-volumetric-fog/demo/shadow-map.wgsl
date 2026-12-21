// The demo's sun shadow map: for each texel, the scene's depth seen from the sun (orthographic), written
// through frag_depth, 1 where nothing is hit. The same mapping as `viewProjection` in sun-view.ts.
import { demoMarch } from "./scene.wgsl";

struct SunMap { centre: vec3f, radius: f32, right: vec3f, range: f32, up: vec3f, size: f32, toward: vec3f, _pad0: f32 }
struct Out { @location(0) color: vec4f, @builtin(frag_depth) depth: f32 }

@group(0) @binding(0) var<uniform> sunMap: SunMap;

@fragment fn fs_main(@builtin(position) position: vec4f) -> Out {
  let uv = position.xy / sunMap.size;
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let start = sunMap.centre + sunMap.right * (ndc.x * sunMap.radius) + sunMap.up * (ndc.y * sunMap.radius) + sunMap.toward * (0.5 * sunMap.range);
  let t = demoMarch(start, -sunMap.toward, sunMap.range);
  var out: Out;
  out.color = vec4f(0.0);
  out.depth = select(1.0, t / sunMap.range, t >= 0.0);
  return out;
}
