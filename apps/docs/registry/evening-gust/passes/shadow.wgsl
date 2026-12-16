import { gustSlat } from "../evening-gust.wgsl";
struct Shadow { @location(0) color: vec4f, @builtin(frag_depth) depth:f32 }
@fragment fn fs_main(@builtin(position) pixel:vec4f) -> Shadow {
  let roof = (pixel.xy/512.0-.5)*10.0+vec2f(0,3);
  return Shadow(vec4f(0),select(1.0,.5,gustSlat(roof)));
}
