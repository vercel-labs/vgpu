import { nishitaSingleScatter, nishitaEarth } from "./nishita-single-scatter.wgsl";
struct Ray { origin: vec3f, direction: vec3f, sun: vec3f }
@group(0) @binding(0) var<uniform> ray: Ray;

@fragment fn fs_main() -> @location(0) vec4f {
  return vec4f(nishitaSingleScatter(ray.origin, ray.direction, ray.sun, nishitaEarth(), 64u, 32u), 1.0);
}
