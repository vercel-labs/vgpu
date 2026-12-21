import { parallelSplitShadowSelect, parallelSplitShadowBlend } from "../parallel-split-shadow-maps.wgsl";
@group(0) @binding(0) var<uniform> ends: vec4f;
@group(0) @binding(1) var<uniform> view: vec4f;

// The depth of a tilted floor, with one false colour per shadow map.
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let uv = (p.xy - view.xy * 0.5) / view.y;
  let depth = 4.8 / max(0.08, uv.y + 0.50 - uv.x * 0.16);
  let x = depth * (uv.x + 0.13*uv.y) + 0.65*sin(view.z*0.35);
  let q = vec2f(x,depth) * 0.33;
  let edge = abs(fract(q)-0.5);
  let line = smoothstep(vec2f(0.46),vec2f(0.46)+max(fwidth(q),vec2f(0.01)),edge);
  let s = parallelSplitShadowSelect(depth,1.0,ends,4u);
  let colors = array<vec3f,4>(vec3f(0.98,0.37,0.30),vec3f(1.0,0.76,0.38),vec3f(0.16,0.75,0.72),vec3f(0.26,0.30,0.65));
  let tint = mix(colors[s.index],colors[s.next],parallelSplitShadowBlend(s,0.0,1.0));
  let shade = select(0.39,1.0,fract(q.x*0.55 - q.y*0.26)>0.24);
  return vec4f(tint * shade * (1.0-0.46*max(line.x,line.y)),1.0);
}
