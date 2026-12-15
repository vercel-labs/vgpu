import { foundryMetal } from "./foundry.wgsl";

@fragment fn fs_main() -> @location(0) vec4f {
  let center = vec3f(1.25,0,0);
  return vec4f(foundryMetal(center,1.25,0.0), foundryMetal(center,1.25,1.0),
    foundryMetal(vec3f(0),0.72,1.0), foundryMetal(vec3f(0),1.25,1.0));
}
