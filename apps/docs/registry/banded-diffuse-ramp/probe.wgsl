import { BandedDiffuseBands, bandedDiffuse, bandedDiffuseOffset, bandedDiffuseRamp, bandedDiffuseSoftness } from "./banded-diffuse-ramp.wgsl";
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let x = (floor(p.x) + select(.25,0.,p.y>=6.) + select(0.,floor(p.y)-4.,p.y>=4. && p.y<6.)) / select(16., 256., p.y > 2.);
  let b = BandedDiffuseBands(vec3f(.25,.5,.75),vec4f(.125,.375,.625,1));
  let w = select(bandedDiffuseSoftness(x),0.,p.y>=6.);
  return vec4f(bandedDiffuse(x,b,w),bandedDiffuseOffset(x,-.125),bandedDiffuseRamp(x,b.levels),w);
}
