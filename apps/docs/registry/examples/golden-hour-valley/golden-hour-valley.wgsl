import { SkyViewLut, skyViewLutLuminance } from "../../sky-view-lut/sky-view-lut.wgsl";
import { HosekWilkieSkyState, hosekWilkieSkyRadiance } from "../../hosek-wilkie-sky/hosek-wilkie-sky.wgsl";

// Use the same radiance scale for the sky seen by the lens and by the diffuse probe.
export fn valleySky(dir: vec3f, analytic: f32, fit: HosekWilkieSkyState, sky: SkyViewLut,
  table: texture_2d<f32>, samp: sampler) -> vec3f {
  let d = normalize(vec3f(dir.x,max(0.001,dir.y),dir.z));
  if (analytic > 0.5) { return hosekWilkieSkyRadiance(fit,d)/290.0; }
  return skyViewLutLuminance(sky,table,samp,d);
}
