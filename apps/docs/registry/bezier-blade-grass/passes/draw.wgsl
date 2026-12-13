import { bezierBladeSlot, bezierBladeUnpack, bezierBladeStripVertex, bezierBladeRootOcclusion } from "../bezier-blade-grass.wgsl";

@group(0) @binding(0) var<uniform> vp: mat4x4f;
@group(0) @binding(1) var<storage, read> blades: array<vec4f>;
@group(0) @binding(2) var<storage, read> visible: array<u32>;

struct Vertex { @builtin(position) position: vec4f, @location(0) color: vec3f }
@vertex fn vs_main(@builtin(vertex_index) vertex: u32, @builtin(instance_index) instance: u32) -> Vertex {
  let i = visible[bezierBladeSlot(vertex, instance, arrayLength(&visible) / 2u)];
  let blade = bezierBladeUnpack(blades[i], blades[i+1u], blades[i+2u]);
  let v = bezierBladeStripVertex(blade, vertex);
  let light = 0.38 + 0.8 * abs(dot(v.normal, vec3f(0.8, 0.48, -0.36)));
  let albedo = mix(vec3f(0.016, 0.13, 0.071), vec3f(0.64, 0.8, 0.18), blade.tint * v.t);
  return Vertex(vp * vec4f(v.position, 1), albedo * light * bezierBladeRootOcclusion(v.t));
}
@fragment fn fs_main(v: Vertex) -> @location(0) vec4f { return vec4f(v.color, 1); }
