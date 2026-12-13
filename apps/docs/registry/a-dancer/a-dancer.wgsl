// Orthographic view. Floor is y=0, the audience looks along -Z.
export struct Stage { size: vec2f, yaw: f32, linear: f32, zoom: f32, shadow: f32, time: f32, pad: f32 }
export fn stageOrigin(size:vec2f) -> vec2f {
  return select(vec2f(.68,.885),vec2f(.5,.81),size.x/size.y<1.23);
}
export fn stageScale(size:vec2f) -> f32 {
  return select(min(.365*size.y,.283*size.x),min(.275*size.y,.444*size.x),size.x/size.y<1.23);
}
