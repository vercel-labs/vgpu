import { EdgeLinesParams, edgeLinesResolve } from "../depth-normal-edge-lines.wgsl";
@group(0) @binding(0) var colour:texture_2d<f32>;
@group(0) @binding(1) var geometry:texture_2d<f32>;
@group(0) @binding(2) var<uniform> ink:EdgeLinesParams;
@fragment fn fs_main(@builtin(position) pixel:vec4f)->@location(0) vec4f {
  let p = vec2i(pixel.xy);
  let c = textureLoad(colour,p,0);
  return vec4f(edgeLinesResolve(geometry,colour,p,ink),c.a);
}
