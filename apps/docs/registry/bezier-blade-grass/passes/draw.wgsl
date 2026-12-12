import { bezierBladePoint, bezierBladeTangent, bezierBladeShadingNormal, bezierBladeTaper, bezierBladeRootOcclusion } from "../bezier-blade-grass.wgsl";

@group(0) @binding(0) var<uniform> vp: mat4x4f;
@group(0) @binding(1) var<storage, read> blades: array<vec4f>;
@group(0) @binding(2) var<storage, read> visible: array<u32>;

struct Vertex { @builtin(position) position: vec4f, @location(0) color: vec3f }
@vertex fn vs_main(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> Vertex {
  let far = vertex >= 12u;
  let t = f32((vertex % 12u) / 2u) / select(5.0, 2.0, far);
  let i = visible[instance + select(0u, arrayLength(&visible) / 2u, far)];
  let root = blades[i];
  let tip = blades[i+1u];
  let shape = blades[i+2u];
  let axis = vec3f(tip.w, 0, shape.y);
  let middle = vec3f(0, shape.x, 0);
  let center = root.xyz + bezierBladePoint(middle, tip.xyz, t);
  let side = select(-1.0, 1.0, vertex % 2u == 1u);
  let p = center + axis * (side * shape.w * bezierBladeTaper(t));
  let n = bezierBladeShadingNormal(bezierBladeTangent(middle, tip.xyz, t), axis);
  let light = 0.38 + 0.8 * abs(dot(n, vec3f(0.8, 0.48, -0.36)));
  let albedo = mix(vec3f(0.016, 0.13, 0.071), vec3f(0.64, 0.8, 0.18), shape.z * t);
  return Vertex(vp * vec4f(p, 1), albedo * light * bezierBladeRootOcclusion(t));
}
@fragment fn fs_main(v: Vertex) -> @location(0) vec4f { return vec4f(v.color, 1); }
