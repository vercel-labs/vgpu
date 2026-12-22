import { Camera } from "./dessert.wgsl";
@group(0) @binding(0) var studio: texture_2d<f32>;
@group(0) @binding(1) var liquid: texture_2d<f32>;
@group(0) @binding(2) var<uniform> camera: Camera;
@group(0) @binding(3) var<uniform> stacked: u32;

@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  var xy = pixel.xy;
  if (stacked != 0u && xy.y >= camera.size.y) { xy += vec2f(camera.size.x*0.5,-camera.size.y); }
  let q = vec2i(xy);
  let back = textureLoad(studio,q,0);
  let surface = textureLoad(liquid,q,0);
  let blur = camera.scale*0.31*smoothstep(3.2,16,abs(back.a-3));
  let end = vec2i(camera.size)-1;
  var c = back.rgb;
  var shadow = 0.0;
  for (var i=0; i<16; i++) {
    let a = f32(i)*2.39996;
    let disk = vec2f(cos(a),sin(a))*sqrt((f32(i)+0.5)/16);
    c += textureLoad(studio,clamp(vec2i(xy+disk*blur),vec2i(0),end),0).rgb;
    let delta = camera.scale*(disk*0.29-vec2f(0.19,0.12));
    shadow += textureLoad(liquid,clamp(vec2i(xy+delta),vec2i(0),end),0).a;
  }
  c = c/17*(1-0.032*shadow*smoothstep(-3,1,back.a));
  let uv = xy/camera.size-0.5;
  return vec4f(mix(c,surface.rgb,surface.a)*(1-0.62*dot(uv,uv)),1);
}
