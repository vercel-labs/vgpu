export struct View { scale: vec2f, pan: f32, time: f32 }

export fn projectTank(p: vec3f, view: View) -> vec4f {
  return vec4f((p.xy - vec2f(12 + view.pan, 7)) * view.scale, 0.9 - 0.15 * p.z, 1);
}
