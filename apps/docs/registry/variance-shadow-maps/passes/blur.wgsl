import { varianceShadowEncode } from "../variance-shadow-maps.wgsl";
@group(0) @binding(0) var source: texture_2d<f32>;
@group(0) @binding(1) var<uniform> horizontal: u32;

@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec2f {
  let axis = vec2i(i32(horizontal), 1 - i32(horizontal));
  let edge = vec2i(textureDimensions(source)) - 1;
  var sum = vec2f(0);
  for (var tap = -2; tap <= 2; tap++) {
    let xy = clamp(vec2i(p.xy) + axis * tap, vec2i(0), edge);
    let m = textureLoad(source, xy, 0).rg;
    let weight = select(select(1.0, 4.0, abs(tap)==1), 6.0, tap==0);
    sum += weight * select(m, varianceShadowEncode(m.x), horizontal==1u);
  }
  return sum * 0.0625;
}
