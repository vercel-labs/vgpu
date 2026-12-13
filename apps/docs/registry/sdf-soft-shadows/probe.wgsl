import { sdfSoftShadow, sdfAmbientOcclusion, SdfShadowOptions } from "./sdf-soft-shadows.wgsl";
@fragment fn fs_main(@builtin(position) f: vec4f) -> @location(0) vec4f {
  let p = vec3f(0.5+floor(f.x)/256.0,0,0);
  let n = vec3f(0,1,0);
  let a = sdfSoftShadow(p,n,SdfShadowOptions(0.002,8.0,0.04,0.004,256u));
  let b = sdfSoftShadow(p,n,SdfShadowOptions(0.002,8.0,0.15,0.02,32u));
  return vec4f(a,b,sdfAmbientOcclusion(p,n,2.0),1);
}
