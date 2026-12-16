import { strandShiftTangent, strandDiffuse, strandSpecular } from "./strand-anisotropic-highlights.wgsl";

@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let t = vec3f(0, 1, 0);
  let x = floor(p.x) / 32.0 - 1.0;
  let h = vec3f(sqrt(1.0 - x*x), x, 0);
  let shifted = strandShiftTangent(t, vec3f(0, 0, 1), x);
  if (p.y < 1.0) {
    return vec4f(shifted, strandDiffuse(t, h));
  }
  return vec4f(strandSpecular(t, h, 2.0), strandSpecular(t, h, 37.0),
    strandSpecular(shifted, h, 8.0), strandDiffuse(shifted, h));
}
