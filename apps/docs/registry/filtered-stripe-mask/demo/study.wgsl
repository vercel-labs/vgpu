import { stripeMaskCoverage, stripeMaskFootprint } from "../filtered-stripe-mask.wgsl";
struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> view: View;

@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = (p.xy - .5*view.size)/view.size.y;
  // A folded sheet of stripes. The pitch contracts continuously toward the horizon.
  let height = q.y + .16*cos(5.*q.x+view.time*.3) + .055*sin(q.x*12.+view.time*.4);
  let phase = .69*exp(4.8*(.55-height))+.16*view.time;
  let ink = stripeMaskCoverage(phase,.4,stripeMaskFootprint(phase));
  let dye = mix(vec3f(.18,.76,.82),vec3f(1.,.51,.24),smoothstep(-.45,.45,q.x));
  return vec4f(mix(vec3f(.025,.008,.067),dye,ink),1.);
}
