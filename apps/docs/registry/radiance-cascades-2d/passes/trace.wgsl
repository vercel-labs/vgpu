import { radianceCascades2dCoverage, radianceCascades2dDirection, radianceCascades2dMarchStart, radianceCascades2dMarchStep } from "../radiance-cascades-2d.wgsl";

struct Level { pitch: f32, start: f32, end: f32, angles: f32, rows: f32, scale: i32, coverage: u32 }
@group(0) @binding(0) var<uniform> level: Level;
@group(0) @binding(1) var field: texture_2d<f32>;
@group(0) @binding(2) var emission: texture_2d<f32>;
@group(0) @binding(3) var occlusion: texture_2d<f32>;

// Each horizontal strip is a full grid of probe positions for one direction.
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(emission));
  let index = floor(pos.y / level.rows);
  let origin = min(size-0.5, vec2f(pos.x,pos.y-index*level.rows)*level.pitch);
  let dir = radianceCascades2dDirection(index,level.angles);
  var previous = vec2i(-1);
  var state = radianceCascades2dMarchStart(level.start);
  for (var i = 0; i < 64 && state.t < level.end; i++) {
    let p = origin + state.t*dir;
    if (any(p < vec2f(0.0)) || any(p >= size)) { break; }
    let cell = vec2i(p);
    let d = textureLoad(field,cell/level.scale,0).r;
    var hit = vec4f(0.0,0.0,0.0,1.0);
    // A half-pixel march can visit one cell twice. Composite its coverage once.
    if (d == 0.0 && any(cell != previous)) {
      previous = cell;
      let lamp = textureLoad(emission,cell,0);
      hit = vec4f(lamp.rgb,1.0-radianceCascades2dCoverage(lamp,level.coverage));
      if (textureLoad(occlusion,cell,0).r >= 0.5) { hit = vec4f(0.0); }
    }
    // Leave room for the two cell half-diagonals. JFA itself is approximate.
    state = radianceCascades2dMarchStep(state, (d-1.415)*f32(level.scale), hit);
    if (state.interval.a == 0.0) { break; }
  }
  return state.interval;
}
