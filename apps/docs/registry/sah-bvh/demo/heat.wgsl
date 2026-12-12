import { SahBvhNode, SahBvhTriangle } from "../types.wgsl";
import { Ray } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { sahBvhClosestHit } from "../sah-bvh.wgsl";
@group(0) @binding(0) var<storage, read> nodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> order: array<u32>;
@group(0) @binding(2) var<storage, read> triangles: array<SahBvhTriangle>;
struct Camera { size: vec2f, time: f32 }
@group(0) @binding(3) var<uniform> camera: Camera;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = (frag.xy - 0.5 * camera.size) / camera.size.y;
  let angle = 0.55 + 0.35 * sin(0.4 * camera.time);
  let forward = vec3f(sin(angle), 0., -cos(angle));
  let right = vec3f(cos(angle), 0., sin(angle));
  let up = vec3f(0., 1., 0.);
  let origin = -forward * 6. + up * 0.22;
  let h = sahBvhClosestHit(Ray(origin, 0., normalize(forward * 1.49 + uv.x * right - uv.y * up), 20.));
  let x = smoothstep(18., 140., f32(h.steps));
  let cold = mix(vec3f(.012,.025,.15), vec3f(.015,.56,.85), smoothstep(0.,.32,x));
  let warm = mix(vec3f(.94,.055,.015), vec3f(1.,.88,.28), smoothstep(.6,1.,x));
  let heat = mix(cold,warm,smoothstep(.29,.59,x));
  let background = vec3f(.002,.004,.012) + .035 * cold;
  return vec4f(select(heat, background, h.id == 0xffffffffu), 1.);
}
