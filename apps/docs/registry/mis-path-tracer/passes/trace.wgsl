import { Ray, rayAt } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SahBvhNode, SahBvhTriangle } from "../../sah-bvh/types.wgsl";
import { sahBvhTriangle } from "../../sah-bvh/access.wgsl";
import { sahBvhClosestHit, sahBvhAnyHit } from "../../sah-bvh/sah-bvh.wgsl";
import { sobolOwen2d, sobolOwen4d, sobolOwenHashCombine } from "../../owen-scrambled-sobol/owen-scrambled-sobol.wgsl";
import { MisMaterial, misEvaluate, misPowerHeuristic, misPathTracerBounce, misLightPdf, misRoulette, misBasis, misSampleLight, misLightIndex, misAreaVector } from "../mis-path-tracer.wgsl";
import { misMaterial } from "../access.wgsl";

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

// Light-only excludes BSDF-hit emission after the camera. BSDF-only skips this branch.
fn direct(p: vec3f, geometric: vec3f, frame: mat3x3f, view: vec3f, mat: MisMaterial, u: vec3f) -> vec3f {
  let id = misLightIndex(camera.lights,u.x);
  let light = misSampleLight(p,sahBvhTriangle(id),u.yz,camera.lights);
  let d = light.distance;
  let direction = light.direction;
  if (d <= .0004 || dot(direction,geometric) <= 0.) { return vec3f(0.); }
  let f = misEvaluate(view,transpose(frame)*direction,mat.colour,mat.roughness);
  if (f.w <= 0.) { return vec3f(0.); }
  if (sahBvhAnyHit(Ray(p,.0001,direction,d-.0002))) { return vec3f(0.); }
  let pdf = light.pdf;
  let w = select(misPowerHeuristic(pdf,f.w),1.,camera.mode == 1u);
  return f.rgb * misMaterial(id).emission * (w / pdf);
}

fn trace(primary: Ray, seed: u32) -> vec3f {
  var ray = primary;
  var beta = vec3f(1.);
  var radiance = vec3f(0.);
  var lastPdf = 0.;
  for (var depth = 0u; depth <= camera.depth; depth++) {
    let h = sahBvhClosestHit(ray);
    if (h.id == 0xffffffffu) { break; }
    let m = misMaterial(h.id);
    if (h.id < camera.lights) {
      var w = 1.;
      if (depth > 0u && camera.mode != 2u) {
        let lightPdf = misLightPdf(ray.direction*h.t,misAreaVector(sahBvhTriangle(h.id)),camera.lights);
        w = select(misPowerHeuristic(lastPdf,lightPdf),0.,camera.mode == 1u);
      }
      radiance += beta * m.emission * w;
      break;
    }
    if (depth == camera.depth) { break; }
    let point = rayAt(ray,h.t);
    let normal = normalize((1.-h.u-h.v)*m.a+h.u*m.b+h.v*m.c);
    let face = normalize(misAreaVector(sahBvhTriangle(h.id)));
    let geometric = faceForward(face,ray.direction,face);
    let n = select(normal,-normal,dot(normal,geometric)<0.);
    let frame = misBasis(n);
    let v = transpose(frame)*(-ray.direction);
    if (v.z <= 0.) { break; }
    let p = point + geometric*.0001;
    let key = sobolOwenHashCombine(seed,depth*2u+1u);
    let u = sobolOwen4d(camera.index,key);
    if (camera.lights > 0u && camera.mode != 2u) {
      radiance += beta * direct(p,geometric,frame,v,m,u.xyz);
    }
    if (camera.mode == 1u && depth+1u == camera.depth) { break; }
    let xi = sobolOwen2d(camera.index,sobolOwenHashCombine(seed,depth*2u+2u));
    let next = misPathTracerBounce(v,m.colour,m.roughness,xi);
    let outgoing = frame*next.direction;
    if (dot(outgoing,geometric) <= 0.) { break; }
    lastPdf = next.pdf;
    beta *= next.weight;
    if (depth >= 2u && camera.roulette != 0u) { beta = misRoulette(beta,u.w); }
    if (all(beta == vec3f(0.))) { break; }
    ray = Ray(p,.0001,normalize(outgoing),1e20);
  }
  return radiance;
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
  samples[i] = vec4f(trace(Ray(camera.eye,.0001,d,1e20),seed),1.);
}
