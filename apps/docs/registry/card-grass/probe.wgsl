import { cardGrassVertex, cardGrassMask } from "./card-grass.wgsl";
@fragment fn fs_main(@builtin(position) p:vec4f) -> @location(0) vec4f {
  let v = cardGrassVertex(u32(p.x), vec3f(1,2,3), vec2f(4,5), .37, vec2f(.75,-.5));
  return vec4f(v.position, cardGrassMask(v.uv * vec2f(.5,1) + vec2f(.25,0),0.0));
}
