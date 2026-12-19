import { foundryCasting } from "./foundry.wgsl";

@fragment fn fs_main() -> @location(0) vec4f {
  return vec4f(foundryCasting(vec3f(0),0,0,0), foundryCasting(vec3f(0),1,0,0),
    foundryCasting(vec3f(1.54,0,0),1,1,0), foundryCasting(vec3f(1,0,0),1,1,0));
}
