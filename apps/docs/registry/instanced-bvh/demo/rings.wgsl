import { Ray } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SahBvhNode } from "../../sah-bvh/types.wgsl";
import { InstancedBvhRecord, InstancedBvhTriangle, InstancedBvhHit, instancedBvhStart, instancedBvhNodeStep, instancedBvhInstanceStep, instancedBvhTriangleStep } from "../instanced-bvh.wgsl";

@group(0) @binding(0) var<storage, read> topNodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> instances: array<InstancedBvhRecord>;
@group(0) @binding(2) var<storage, read> meshNodes: array<SahBvhNode>;
@group(0) @binding(3) var<storage, read> triangles: array<InstancedBvhTriangle>;
struct Camera { size: vec2f }
@group(0) @binding(4) var<uniform> camera: Camera;

fn trace(ray: Ray, shadow: bool) -> InstancedBvhHit {
  var s = instancedBvhStart(ray, arrayLength(&topNodes), shadow);
  while (!s.done) {
    if (s.needsInstance) { s = instancedBvhInstanceStep(s, instances[s.index]); }
    else if (s.needsTriangle) { s = instancedBvhTriangleStep(s, triangles[s.index]); }
    else if (s.inMesh) { s = instancedBvhNodeStep(s, meshNodes[s.index]); }
    else { s = instancedBvhNodeStep(s, topNodes[s.index]); }
  }
  return s.best;
}

@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let uv = (pixel.xy - camera.size * 0.5) / min(camera.size.x / 5.65, camera.size.y / 3.7);
  let d = normalize(vec3f(0., -.27, -1.));
  let o = vec3f(uv.x, uv.y*d.z, -uv.y*d.y) - d * 6.;
  let h = trace(Ray(o, 0., d, 12.), false);
  let key = normalize(vec3f(-.32, 1., .55));
  if (h.instanceId == 0xffffffffu) {
    let floorPoint = o + d * ((-1.55-o.y) / d.y);
    let ground = mix(vec3f(.99,.97,.93), vec3f(.68,.74,.86), smoothstep(-2., 2., -uv.y));
    let shadow = trace(Ray(floorPoint, 0., key, 5.), false);
    let fade = 1. - smoothstep(.3, 3.2, shadow.t);
    return vec4f(ground * mix(vec3f(1.), vec3f(.67,.72,.81), fade), 1.);
  }
  // The page assigns consecutive IDs to index its three materials, not leaf slots.
  let paints = array(vec3f(.055,.23,.88), vec3f(.99,.27,.055), vec3f(.08,.16,.27));
  let p = o + d * h.t;
  let inv = instances[h.instanceId].inverse;
  let local = (inv * vec4f(p, 1.)).xyz;
  let normal = local - vec3f(normalize(local.xy), 0.);
  let n = normalize((vec4f(normal, 0.) * inv).xyz);
  let shadow = trace(Ray(p + .004*n, 0., key, 5.), true);
  let light = max(dot(n, key), 0.) * select(.22, 1., shadow.instanceId == 0xffffffffu);
  let reflection = reflect(d, n);
  let strip = smoothstep(.87,.98,dot(reflection, normalize(vec3f(-.25,.8,.53))));
  let edge = pow(1.-clamp(dot(n,-d),0.,1.), 3.);
  let color = paints[h.instanceId] * (.45 + .15*n.y + .58*light);
  return vec4f(mix(color, vec3f(1.), .62*strip + .4*edge), 1.);
}
