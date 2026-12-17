import { stochasticDensityKeep } from "./stochastic-density-lod.wgsl";

@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let id = u32(p.x);
  let d = 4.0 + floor(p.y) / 8.0;
  return vec4f(stochasticDensityKeep(id, d, 4.0, 12.0),
               stochasticDensityKeep(id, d, 4.0, 4.0),
               stochasticDensityKeep(id, d, 4.0, 2.0),
               stochasticDensityKeep(~id, d, 4.0, 12.0));
}
