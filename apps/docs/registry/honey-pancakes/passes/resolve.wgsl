import { View } from "../breakfast.wgsl";
@group(0) @binding(0) var plate: texture_2d<f32>;
@group(0) @binding(1) var syrup: texture_2d<f32>;
@group(0) @binding(2) var<uniform> view: View;
fn sampleColor(p: vec2i) -> vec3f {
  let q = clamp(p,vec2i(0),vec2i(view.size)-1);
  let bg = textureLoad(plate,q,0);
  let honey = textureLoad(syrup,q,0);
  return mix(bg.rgb,honey.rgb,honey.a);
}
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let p = vec2i(pixel.xy);
  let bg = textureLoad(plate,p,0);
  let honey = textureLoad(syrup,p,0);
  let blur = view.scale*0.28*smoothstep(3,14,abs(bg.a-4))*(1-honey.a);
  var color = sampleColor(p);
  var shade = 0.0;
  for (var i=0; i<16; i++) {
    let a = 2.39996*f32(i);
    let disk = vec2f(cos(a),sin(a))*sqrt((f32(i)+0.5)/16);
    color += sampleColor(vec2i(pixel.xy+disk*blur));
    let offset = vec2i((disk*0.34-vec2f(0.21,0.22))*view.scale);
    shade += textureLoad(syrup,clamp(p+offset,vec2i(0),vec2i(view.size)-1),0).a;
  }
  let uv = pixel.xy/view.size-0.5;
  color *= (1-0.53*dot(uv,uv))/17;
  if (bg.a > -2.5 && honey.a == 0) { color *= 1-vec3f(0.38,0.54,0.61)*shade/16; }
  return vec4f(color,1);
}
