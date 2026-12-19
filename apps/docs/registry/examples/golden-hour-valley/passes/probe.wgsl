import { valleySky } from "../golden-hour-valley.wgsl";
import { shEquirectDirection } from "../../../sh-irradiance/sh-irradiance.wgsl";
import { SkyViewLut } from "../../../sky-view-lut/sky-view-lut.wgsl";
import { HosekWilkieSkyState } from "../../../hosek-wilkie-sky/hosek-wilkie-sky.wgsl";
@group(0) @binding(0) var<uniform> sky: SkyViewLut;
@group(0) @binding(1) var<uniform> fit: HosekWilkieSkyState;
@group(0) @binding(2) var table: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;
@group(0) @binding(4) var<uniform> analytic: f32;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let d = shEquirectDirection(uv);
  let light = valleySky(d,analytic,fit,sky,table,samp);
  return vec4f(select(light*0.07,light,d.y>0),1);
}
