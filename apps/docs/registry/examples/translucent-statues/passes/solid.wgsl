// The solid as the eye sees it: the light that came through it, under the highlights of a clear coat.
import { ltcInverseMatrix, ltcRectLight, ltcSpecularScale, ltcTableUv } from "../../../ltc-area-lights/ltc-area-lights.wgsl";
import { floorCell } from "../floor.wgsl";
import { ggxSchlickFresnel } from "../../../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
import { Ray } from "../../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SahBvhNode, SahBvhTriangle, SahBvhHit } from "../../../sah-bvh/types.wgsl";
import { sahBvhStart, sahBvhStep, sahBvhTriangleStep } from "../../../sah-bvh/sah-bvh.wgsl";
struct Vertex { position: vec3f, normal: vec3f }
struct Camera { clip: mat4x4f, eye: vec3f }
struct Lamp { corner: vec3f, u: vec3f, v: vec3f, emission: vec3f }
struct Coat {
  lamps: array<Lamp, 3>,
  ambient: vec3f, count: u32,
  floor: vec3f, seen: u32,
  base: vec3f, weight: f32,
  shine: f32, roughness: f32, grid: u32, coarse: u32,
}
@group(0) @binding(0) var<storage, read> mesh: array<Vertex>;
@group(0) @binding(1) var<storage, read> corners: array<u32>;
@group(0) @binding(2) var<storage, read> scattered: array<vec4f>;
@group(0) @binding(3) var<storage, read> ground: array<vec4f>;
@group(0) @binding(4) var<uniform> camera: Camera;
@group(0) @binding(5) var<uniform> coat: Coat;
@group(0) @binding(6) var matrixTable: texture_2d<f32>;
@group(0) @binding(7) var amplitudeTable: texture_2d<f32>;
@group(0) @binding(8) var tableSampler: sampler;
@group(0) @binding(9) var<storage, read> irradiance: array<vec4f>;
@group(0) @binding(10) var<storage, read> nodes: array<SahBvhNode>;
@group(0) @binding(11) var<storage, read> order: array<u32>;
@group(0) @binding(12) var<storage, read> triangles: array<SahBvhTriangle>;
// Centroid sampling: at a silhouette the pixel's middle can lie outside the triangle, where values would be extrapolated.
struct Out {
  @builtin(position) clip: vec4f,
  @location(0) @interpolate(perspective, centroid) light: vec3f,
  @location(1) @interpolate(perspective, centroid) normal: vec3f,
  @location(2) @interpolate(perspective, centroid) position: vec3f,
  @location(3) @interpolate(perspective, centroid) seen: vec3f,
}
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Out {
  let v = corners[i];
  let p = mesh[v].position;
  let light = mix(coat.base * irradiance[v].rgb, scattered[v].rgb, coat.weight);
  return Out(camera.clip * vec4f(p, 1.0), light, mesh[v].normal, p, ground[coat.seen + v].rgb);
}
fn trace(ray: Ray) -> SahBvhHit {
  var s = sahBvhStart(ray, arrayLength(&nodes), false);
  while (!s.done) {
    if (s.first < s.end) {
      let id = order[s.first];
      s = sahBvhTriangleStep(s, id, triangles[id]);
    } else {
      s = sahBvhStep(s, nodes[s.node]);
    }
  }
  return s.best;
}
// What a mirror-like ray sees when it leaves the solid: the floor below, the surroundings above.
fn around(start: vec3f, direction: vec3f) -> vec3f {
  let at = start.xz - direction.xz * start.y / min(direction.y, -0.02);
  let c = vec2u(clamp(floorCell(at, coat.grid) + 0.5, vec2f(0.0), vec2f(f32(coat.grid - 1u))));
  let w = vec2u(clamp(floorCell(at, coat.coarse) + 0.5, vec2f(0.0), vec2f(f32(coat.coarse - 1u))));
  let light = ground[c.x + c.y * coat.grid].rgb + ground[coat.grid * coat.grid + w.x + w.y * coat.coarse].rgb;
  let blur = 0.05 + coat.roughness * coat.roughness;
  return mix(coat.floor * light / 3.14159265, coat.ambient, smoothstep(-blur, blur, direction.y));
}
@fragment fn fs_main(in: Out) -> @location(0) vec4f {
  var colour = in.light / 3.14159265;
  if (coat.shine > 0.0) {
    let view = normalize(camera.eye - in.position);
    let normal = normalize(in.normal);
    let nv = max(dot(normal, view), 1e-3);
    colour *= 1.0 - ggxSchlickFresnel(nv, coat.shine);
    let uv = ltcTableUv(coat.roughness, nv);
    let inverse = ltcInverseMatrix(textureSampleLevel(matrixTable, tableSampler, uv, 0.0));
    let scale = ltcSpecularScale(textureSampleLevel(amplitudeTable, tableSampler, uv, 0.0), vec3f(coat.shine));
    let bounce = reflect(-view, normal);
    var mirrored = around(in.position, bounce);
    // Folds reflect the solid itself. Worth a ray only where the coat reflects much, near its outlines.
    let near = smoothstep(1.3, 2.2, scale.g / max(coat.shine, 0.02));
    if (near > 0.0) {
      let hit = trace(Ray(in.position + normal * 3e-3, 1e-3, bounce, 1e9));
      if (hit.id != 0xffffffffu) {
        let k = 3u * hit.id;
        let light = (1.0 - hit.u - hit.v) * scattered[corners[k]].rgb + hit.u * scattered[corners[k + 1u]].rgb + hit.v * scattered[corners[k + 2u]].rgb;
        mirrored = mix(mirrored, light / 3.14159265, near);
      }
    }
    colour += scale * mirrored;
    for (var j = 0u; j < coat.count; j++) {
      let lamp = coat.lamps[j];
      if (all(lamp.emission == vec3f(0.0))) { continue; }
      let centre = lamp.corner + 0.5 * (lamp.u + lamp.v);
      let share = ltcRectLight(normal, view, in.position, inverse, centre, 0.5 * lamp.v, 0.5 * lamp.u, false);
      colour += lamp.emission * scale * share * in.seen[j];
    }
  }
  return vec4f(max(colour, vec3f(0.0)), 1.0);
}
