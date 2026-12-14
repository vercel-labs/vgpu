import { HighlightShapeParams, highlightHalfVector, highlightMask } from "../stylised-highlight-shapes.wgsl";
struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> view: View;

@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let scale = min(view.size.x/3.,view.size.y);
  let uv = (p.xy - .5 * view.size) / scale;
  let k = clamp(round(uv.x), -1., 1.);
  let q = (uv - vec2f(k,0)) / .456;
  let h = vec3f(q,sqrt(saturate(1.-dot(q,q))));
  let stretch = select(vec2f(.54,.03),vec2f(0),k>0.);
  let split = select(vec2f(0),vec2f(.24,0),k==0.);
  let shape = HighlightShapeParams(vec2f(.13+.04*sin(view.time),.17),stretch,split,.6,select(0.,.45,k>0.));
  let z = highlightHalfVector(h,shape).z;
  let shine = highlightMask(z,select(.015,.045,k>0.),fwidth(z));
  let pigment = mix(vec3f(.055,.018,.23),vec3f(.98,.87,.56),shine);
  return vec4f(mix(vec3f(.008,.003,.026),pigment,saturate(.5+(1.-length(q))*.456*scale)),1);
}
