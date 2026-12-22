import { SuggestiveContourCurvature, suggestiveContourValue, suggestiveContourTest } from "../suggestive-contours.wgsl";
// `orbit` is the page's (yaw, pitch, zoom); (0, 0, 1) is the card's view. The ring's up axis is +z.
struct Camera { angle: f32, aspect: f32, orbit: vec3f }
@group(0) @binding(0) var<uniform> camera: Camera;
struct Sample {
  @location(0) point: vec3f,
  @location(1) normal: vec3f,
  @location(2) first: vec4f,
  @location(3) second: vec4f,
  @location(4) tensor: vec4f,
}
struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) radial: f32,
  @location(1) facing: f32,
  @location(2) strength: f32,
}
@vertex fn vs_main(p: Sample) -> Vertex {
  let turn = camera.angle + camera.orbit.x;
  let right = vec3f(cos(turn),sin(turn),0);
  let rise = clamp(atan(0.51) + camera.orbit.y, -1.5, 1.5);
  let eye = vec3f(cos(rise)*vec2f(right.y,-right.x),sin(rise));
  let up = cross(eye,right);
  let extent = max(1.31,1.72/camera.aspect)*camera.orbit.z;
  let xy = vec2f(dot(p.point,right)/camera.aspect,dot(p.point,up))/extent;
  let clip = vec4f(xy,0.5-0.25*dot(eye,p.point),1);
  let c = SuggestiveContourCurvature(p.first.xyz,p.first.w,p.second.xyz,p.second.w,p.tensor);
  let k = suggestiveContourValue(p.normal,eye,c);
  let test = suggestiveContourTest(p.normal,eye,c,0.0);
  let f = dot(p.normal,eye);
  // Interpolate signed strength, not a binary decision, before trimming.
  return Vertex(clip,k,f,test.derivative*(1-f*f));
}
@fragment fn fs_main(v: Vertex) -> @location(0) vec4f {
  let dist = abs(v.radial)/max(1e-6,length(vec2f(dpdx(v.radial),dpdy(v.radial))));
  let ink = (1-smoothstep(0.85,1.85,dist))*smoothstep(0.4,2.2,v.strength);
  let edge = 1-smoothstep(0.85,1.65,abs(v.facing)/max(0.065,2.2*fwidth(v.facing)));
  let paper = vec3f(1,0.995,0.96);
  let fill = mix(paper,vec3f(0.01,0.18,0.88),ink*step(0.0,v.facing));
  return vec4f(mix(fill,vec3f(0.009,0.016,0.045),edge),1);
}
