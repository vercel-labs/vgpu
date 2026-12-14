import { motionBlurWeightExtent } from "./motion-blur-reconstruction.wgsl";
@fragment fn fs_main() -> @location(0) vec4f {
  // d=2, only the neighbour's cone reaches X. Attenuation reaches zero at 5cm.
  return vec4f(motionBlurWeightExtent(2,1,1.02,0.5,4,0.05),
               motionBlurWeightExtent(2,1,1.08,0.5,4,0.05),
               motionBlurWeightExtent(2,1,1.02,0.5,4,0.10),
               motionBlurWeightExtent(2,1.02,1,0.5,4,0.05));
}
