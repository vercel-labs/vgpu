import { depthFootprintGather } from "../depth-footprint.wgsl";
@group(0) @binding(0) var depths: texture_2d<f32>;
@group(0) @binding(1) var point: sampler;
@group(0) @binding(2) var<uniform> size: vec2f;
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let across = size.x >= size.y;
  let half = size * select(vec2f(1,.5),vec2f(.5,1),across);
  let q = pixel.xy/half;
  let uv = (fract(q)-.5)*half/min(half.x,half.y)+.5;
  let z = textureSampleLevel(depths,point,uv,0.0).r;
  let raw = select(vec2f(1,z),vec2f(0),z >= .8);
  let filtered = depthFootprintGather(depths,point,uv,.8,0.0);
  let pair = select(raw,filtered,any(q>=vec2f(1)));
  let mean = pair.y/max(pair.x,.00001);
  let ink = mix(vec3f(1,.78,.37),vec3f(.97,.28,.26),smoothstep(.16,.38,mean));
  let paint = mix(ink,vec3f(.27,.62,.94),smoothstep(.38,.64,mean));
  return vec4f(mix(vec3f(.045,.065,.15),paint,pair.x),1);
}
