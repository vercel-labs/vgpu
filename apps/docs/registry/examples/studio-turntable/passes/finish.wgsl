import { StudioView } from "../studio-turntable.wgsl";
import { filmicToneCurvesPbrNeutral, filmicToneCurvesReinhard, filmicToneCurvesHable, FILMIC_TONE_CURVES_HABLE_DEFAULT } from "../../../filmic-tone-curves/filmic-tone-curves.wgsl";
@group(0) @binding(0) var<uniform> camera: StudioView;
@group(0) @binding(1) var image: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = (pos.xy-camera.size*0.5)*6.0/camera.focal;
  let delta = (p-vec2f(-0.7,-0.4))*vec2f(0.54,0.74);
  let halo = exp(-dot(delta,delta));
  let shadow = vec2f((p.x-0.16)*0.69,(p.y-1.01)/(0.16+sin(camera.pitch)));
  let sweep = (vec3f(0.072,0.017,0.022)+vec3f(0.61,0.28,0.15)*halo+vec3f(0.25,0.087,0.051)*smoothstep(0.1,1.4,p.y))
    *(1.0-0.98*exp(-dot(shadow,shadow)*dot(shadow,shadow)));
  let pixel = textureLoad(image,vec2i(pos.xy),0);
  let hdr = mix(sweep,pixel.rgb,pixel.a);
  var mapped = filmicToneCurvesPbrNeutral(hdr);
  if (camera.curve==1) { mapped = filmicToneCurvesReinhard(hdr); }
  if (camera.curve==2) { mapped = filmicToneCurvesHable(hdr,FILMIC_TONE_CURVES_HABLE_DEFAULT); }
  if (camera.encodeSrgb>0) { mapped=select(mapped*12.92,1.055*pow(max(mapped,vec3f(0)),vec3f(1.0/2.4))-0.055,mapped>vec3f(0.0031308)); }
  return vec4f(mapped,1);
}
