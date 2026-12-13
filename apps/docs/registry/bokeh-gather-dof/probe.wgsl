import { bokehGatherDofCoc, bokehGatherDofLinearDepth } from "./bokeh-gather-dof.wgsl";
@group(0) @binding(0) var<uniform> scale: f32;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let z = array<f32,4>(0.7,2.1,1.05,0.3)[i32(p.x)%4];
  let d = 100. * (z-0.1) / (z*99.9);
  return vec4f(bokehGatherDofCoc(z,1.05,scale,16.), bokehGatherDofLinearDepth(d,0.1,100.),0.,1.);
}
