import { Camera, project, eye } from "./dessert.wgsl";
@group(0) @binding(0) var<storage, read> left: array<vec4f>;
@group(0) @binding(1) var<storage, read> right: array<vec4f>;
@group(0) @binding(2) var<uniform> camera: Camera;
@group(0) @binding(3) var studio: texture_2d<f32>;
struct Drop {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) colour: vec3f,
  @location(2) depth: f32,
}
@vertex fn vs_main(@builtin(vertex_index) vertex: u32, @builtin(instance_index) i: u32) -> Drop {
  let uv = array<vec2f,6>(vec2f(-1,-1), vec2f(1,-1), vec2f(1,1), vec2f(-1,-1), vec2f(1,1), vec2f(-1,1))[vertex];
  let n = arrayLength(&left);
  let thick = i >= n;
  let drop = select(left[i%n],right[i%n],thick);
  let p = drop.xyz-vec3f(select(16.0,0.0,thick),0,8);
  var clip = project(p,camera);
  clip += vec4f(uv*0.39*camera.scale/camera.size,0,0);
  if (drop.w==0) { clip = vec4f(3,3,3,1); }
  let colour = mix(vec3f(0.025,0.52,0.94),vec3f(1,0.34,0.028),select(0.0,camera.syrup,thick));
  return Drop(clip,uv,colour,dot(eye(),p));
}
@fragment fn fs_main(drop: Drop) -> @location(0) vec4f {
  let r2 = dot(drop.uv, drop.uv);
  if (r2 > 1. || drop.depth < textureLoad(studio,vec2i(drop.clip.xy),0).a) { discard; }
  let normal = vec3f(drop.uv, sqrt(1. - r2));
  let light = max(0., dot(normal, vec3f(-0.4,0.5,0.76)));
  return vec4f(drop.colour * (0.32 + 0.68*light) + 0.7*pow(light,24.), 1);
}
