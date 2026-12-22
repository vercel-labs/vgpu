import { radianceCascades2dCoverage, radianceCascades2dGrid } from "../radiance-cascades-2d.wgsl";

struct Base { pitch: f32, scale: i32, coverage: u32 }
@group(0) @binding(0) var<uniform> base: Base;
@group(0) @binding(1) var meanLight: texture_2d<f32>;
@group(0) @binding(2) var linearClamp: sampler;
@group(0) @binding(3) var occlusion: texture_2d<f32>;
@group(0) @binding(4) var emission: texture_2d<f32>;

@group(0) @binding(5) var field: texture_2d<f32>;

// The segment is shorter than one cell diagonal of the probe grid.
fn visible(pixel: vec2f, probe: vec2f) -> bool {
  let delta = probe-pixel;
  let steps = ceil(2.0*max(abs(delta.x),abs(delta.y)));
  for (var i = 1.0; i < steps; i += 1.0) {
    let cell = vec2i(pixel + delta*(i/steps));
    if (textureLoad(occlusion,cell,0).r >= 0.5) { return false; }
  }
  return true;
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  if (textureLoad(occlusion,p,0).r >= 0.5) { return vec4f(0.0,0.0,0.0,1.0); }
  let source = textureLoad(emission,p,0);
  let coverage = radianceCascades2dCoverage(source,base.coverage);
  if (coverage == 1.0) { return vec4f(source.rgb,1.0); }
  let size = vec2f(textureDimensions(meanLight));
  let extent = vec2f(textureDimensions(emission));
  let grid = radianceCascades2dGrid(pos.xy,extent,base.pitch);
  var weighted = textureSampleLevel(meanLight,linearClamp,grid/size,0.0);
  // Away from surfaces the whole footprint is visible; keep hardware filtering.
  let d = textureLoad(field,p/base.scale,0).r;
  if (base.pitch > 1.0 && d <= 1.415*(base.pitch/f32(base.scale)+1.0)) {
    let low = floor(grid-0.5);
    let fraction = grid-0.5-low;
    weighted = vec4f(0.0);
    for (var i = 0; i < 4; i++) {
      let corner = vec2i(i & 1,i >> 1);
      let w = select(1.0-fraction,fraction,corner == vec2i(1));
      let cell = min(low+vec2f(corner),size-1.0);
      let probe = min((cell+0.5)*base.pitch,extent-0.5);
      let sample = textureLoad(meanLight,vec2i(cell),0);
      if (sample.a > 0.0 && visible(pos.xy,probe)) { weighted += sample*w.x*w.y; }
    }
  }
  return vec4f(source.rgb + (1.0-coverage)*weighted.rgb / max(weighted.a, 0.0001), 1.0);
}
