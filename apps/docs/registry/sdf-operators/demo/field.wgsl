import { sdfOperatorsRoundedBox, sdfOperatorsSphere, sdfOperatorsSmoothUnion, sdfOperatorsSmoothSubtract } from "../sdf-operators.wgsl";
struct Image { size: vec2f, time: f32, pad: f32 }
@group(0) @binding(0) var<uniform> image: Image;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = (frag.xy - 0.5 * image.size) / min(image.size.y, image.size.x * 0.65);
  let p = vec3f(dot(uv, vec2f(0.96,-0.28)),dot(uv,vec2f(0.28,0.96)),0);
  let tile = sdfOperatorsRoundedBox(p + vec3f(0.26,0,0),vec3f(0.29,0.24,0.4),0.11);
  let disk = sdfOperatorsSphere(p - vec3f(0.32,0,0),0.29);
  let cut = sdfOperatorsSphere(p + vec3f(0.29,0.04*sin(image.time),0),0.12);
  let d = sdfOperatorsSmoothSubtract(sdfOperatorsSmoothUnion(tile,disk,0.24+0.1*sin(image.time)),cut,0.04);
  let w = 1.4 / image.size.y;
  let base = select(vec3f(0.02,0.5,0.57),vec3f(1.0,0.23,0.065),d<0);
  let stripe = abs(fract(20.0*d+0.5)-0.5);
  let ink = mix(0.29,1.0,smoothstep(0.015,0.015+20.0*w,stripe));
  let col = base * exp(-5.4*abs(d)) * ink + vec3f(0.003,0.008,0.018);
  return vec4f(mix(vec3f(1,0.93,0.75),col,smoothstep(w,2.0*w,abs(d))),1);
}
