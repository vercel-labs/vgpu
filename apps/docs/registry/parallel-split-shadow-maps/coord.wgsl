import { parallelSplitShadowCoord, parallelSplitShadowInside } from "./parallel-split-shadow-maps.wgsl";
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let matrix = mat4x4f(vec4f(1,0,0,0),vec4f(0,1,0,0),vec4f(0,0,0.5,0),vec4f(0.5,0,0,1));
  let coord = parallelSplitShadowCoord(matrix,vec3f(floor(p.x),0.75,1.0));
  return vec4f(coord,select(0.0,1.0,parallelSplitShadowInside(coord)));
}
