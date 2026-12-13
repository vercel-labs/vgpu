export fn radianceCascades2dMerge(near: vec4f, far: vec4f) -> vec4f {
  return vec4f(near.rgb + near.a * far.rgb, near.a * far.a);
}

export fn radianceCascades2dDirection(index: f32, count: f32) -> vec2f {
  let angle = (index + 0.5) * 6.28318530718 / count;
  return vec2f(cos(angle),sin(angle));
}
