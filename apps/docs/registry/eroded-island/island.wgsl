export struct IslandCamera {
  eye: vec3f, time: f32,
  forward: vec3f, _pad0: f32,
  right: vec3f, _pad1: f32,
  up: vec3f, _pad2: f32,
  size: vec2f, _pad3: vec2f,
}
