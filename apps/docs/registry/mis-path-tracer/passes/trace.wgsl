import { Ray } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SahBvhNode, SahBvhTriangle, SahBvhHit } from "../../sah-bvh/types.wgsl";
import { sahBvhStart, sahBvhStep, sahBvhTriangleStep } from "../../sah-bvh/sah-bvh.wgsl";
import { sobolOwen2d, sobolOwenHashCombine } from "../../owen-scrambled-sobol/owen-scrambled-sobol.wgsl";
import { MisMaterial, MisPathTracerOptions, misPathTracerStart, misPathTracerStep, misPathTracerShade } from "../mis-path-tracer.wgsl";

struct Camera {
  eye: vec3f, scale: f32,
  aim: vec3f, depth: u32,
  size: vec2u, lights: u32, mode: u32,
  index: u32, seed: u32, roulette: u32,
}
@group(0) @binding(0) var<storage,read> nodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage,read> order: array<u32>;
@group(0) @binding(2) var<storage,read> triangles: array<SahBvhTriangle>;
@group(0) @binding(3) var<storage,read> materials: array<MisMaterial>;
@group(0) @binding(4) var<storage,read_write> samples: array<vec4f>;
@group(0) @binding(5) var<uniform> camera: Camera;

fn trace(ray: Ray, stopEarly: bool) -> SahBvhHit {
  var s = sahBvhStart(ray, arrayLength(&nodes), stopEarly);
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

fn integrate(primary: Ray, seed: u32) -> vec3f {
  let options = MisPathTracerOptions(camera.depth, camera.lights, camera.mode, camera.roulette != 0u);
  var s = misPathTracerStart(primary, seed, camera.index, options);
  while (!s.done) {
    let hit = trace(s.ray, false);
    s = misPathTracerStep(s, hit);
    if (s.done) { break; }
    var light: SahBvhTriangle;
    var emission: vec3f;
    if (s.lightId != 0xffffffffu) {
      light = triangles[s.lightId];
      emission = materials[s.lightId].emission;
    }
    s = misPathTracerShade(s, triangles[hit.id], materials[hit.id], light, emission);
    if (s.shadow) { s = misPathTracerStep(s, trace(s.ray, true)); }
  }
  return s.radiance;
}

@compute @workgroup_size(8,8) fn cs_main(@builtin(global_invocation_id) tid: vec3u) {
  if (any(tid.xy >= camera.size)) { return; }
  let i = tid.x + tid.y * camera.size.x;
  let seed = sobolOwenHashCombine(camera.seed,i);
  let size = vec2f(camera.size);
  let xy = (vec2f(tid.xy)+sobolOwen2d(camera.index,seed)-.5*size)*(2.*camera.scale/size.y);
  let f = normalize(camera.aim-camera.eye);
  let r = normalize(cross(f,vec3f(0.,1.,0.)));
  let d = normalize(f + xy.x*r - xy.y*cross(r,f));
  samples[i] = vec4f(integrate(Ray(camera.eye,.0001,d,1e20),seed),1.);
}
