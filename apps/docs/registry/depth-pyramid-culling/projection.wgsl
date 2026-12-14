import { depthPyramidProjectBox } from "./depth-pyramid-culling.wgsl";
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let matrix = mat4x4f(vec4f(1,0,0,0),vec4f(0,1,0,0),vec4f(0,0,1,1),vec4f(0,0,-1,0));
  let offsets = array<vec3f,8>(vec3f(0,0,-5),vec3f(0,0,-1.5),vec3f(-1.5,0,0),vec3f(1.5,0,0),vec3f(0,1.5,0),vec3f(0,-1.5,0),vec3f(0),vec3f(0));
  let c = offsets[u32(p.x)] + vec3f(0,0,2);
  let e = select(0.5,3.0,u32(p.x)==6u);
  let box = depthPyramidProjectBox(matrix,c-vec3f(e,e,0),c+vec3f(e,e,select(0.0,1.0,u32(p.x)==1u)),vec2u(100,80),1.0);
  return select(box.rect,vec4f(box.nearest),p.y>1.0);
}
