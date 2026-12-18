import { oklabMix } from "../../../oklab-color/oklab-color.wgsl";
struct Lamp { width: f32 }
@group(0) @binding(0) var<uniform> lamp: Lamp;
@group(0) @binding(1) var letters: texture_2d<f32>;
@group(0) @binding(2) var field: texture_2d<f32>;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  let inside = textureLoad(letters,p,0).r;
  let d = -textureLoad(field,p,0).g;
  let neon = inside*(1.0-smoothstep(lamp.width-0.75,lamp.width+0.75,d));
  let x = pos.x/f32(textureDimensions(letters).x);
  let tint = oklabMix(vec3f(1.0,0.036,0.005),vec3f(1.0,0.015,0.34),smoothstep(0.23,0.86,x));
  return vec4f(neon*max(tint,vec3f(0.0)),neon);
}
