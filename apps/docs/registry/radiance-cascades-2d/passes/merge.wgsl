import { radianceCascades2dMerge, radianceCascades2dGrid, radianceCascades2dDirection } from "../radiance-cascades-2d.wgsl";

struct Grid { rows: f32, parentRows: f32, pitch: f32, angles: f32, end: f32, scale: i32 }
@group(0) @binding(0) var<uniform> grid: Grid;
@group(0) @binding(1) var local: texture_2d<f32>;
@group(0) @binding(2) var parent: texture_2d<f32>;
@group(0) @binding(3) var linearClamp: sampler;
@group(0) @binding(4) var occlusion: texture_2d<f32>;
@group(0) @binding(5) var field: texture_2d<f32>;
@group(0) @binding(6) var emission: texture_2d<f32>;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let index = floor(pos.y / grid.rows);
  let size = vec2f(textureDimensions(parent));
  // Clamp within a strip so filtering never mixes unrelated directions.
  let image = vec2f(textureDimensions(occlusion));
  let origin = min(vec2f(pos.x,pos.y-index*grid.rows)*grid.pitch,image-0.5);
  let centre = radianceCascades2dGrid(origin,image,2.0*grid.pitch);
  let a = centre + vec2f(0.0,2.0*index*grid.parentRows);
  let b = a + vec2f(0.0,grid.parentRows);
  let far = 0.5*textureSampleLevel(parent,linearClamp,a/size,0.0)
          + 0.5*textureSampleLevel(parent,linearClamp,b/size,0.0);
  let near = textureLoad(local,vec2i(pos.xy),0);
  if (near.a == 0.0 || all(far.rgb == vec3f(0.0))) { return radianceCascades2dMerge(near,far); }
  // Heuristic for the gap to the parent footprint (up to 1.5 pitches
  // along either axis). A blocked centre ray need not cover the entire
  // angular bin: retain 1/8 of the far contribution to avoid closing slits.
  let dir = radianceCascades2dDirection(index,grid.angles);
  var t = grid.end;
  for (var i = 0; i < 24 && t < grid.end+1.5*grid.pitch; i++) {
    let p = origin+t*dir;
    if (any(p < vec2f(0.0)) || any(p >= image)) { break; }
    let cell = vec2i(p);
    let distancePx = textureLoad(field,cell/grid.scale,0).r;
    if (distancePx == 0.0 && textureLoad(occlusion,cell,0).r >= 0.5) { return radianceCascades2dMerge(near, far * 0.125); }
    if (distancePx == 0.0 && any(textureLoad(emission,cell,0).rgb > vec3f(0.0))) { break; }
    t += max(0.5,(distancePx-1.415)*f32(grid.scale));
  }
  return radianceCascades2dMerge(near,far);
}
