import { radianceCascades2dMerge } from "../radiance-cascades-2d.wgsl";

struct Grid { rows: f32, parentRows: f32 }
@group(0) @binding(0) var<uniform> grid: Grid;
@group(0) @binding(1) var local: texture_2d<f32>;
@group(0) @binding(2) var parent: texture_2d<f32>;
@group(0) @binding(3) var linearClamp: sampler;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let index = floor(pos.y / grid.rows);
  let size = vec2f(textureDimensions(parent));
  // Clamp within a strip so filtering never mixes unrelated directions.
  let probe = vec2f(pos.x,pos.y-index*grid.rows)*0.5;
  let centre = clamp(probe, vec2f(0.5), vec2f(size.x,grid.parentRows)-0.5);
  let a = centre + vec2f(0.0,2.0*index*grid.parentRows);
  let b = a + vec2f(0.0,grid.parentRows);
  let far = 0.5*textureSampleLevel(parent,linearClamp,a/size,0.0)
          + 0.5*textureSampleLevel(parent,linearClamp,b/size,0.0);
  return radianceCascades2dMerge(textureLoad(local,vec2i(pos.xy),0),far);
}
