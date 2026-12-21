struct Scene { wall: u32, time: f32, aspect: f32 }
@group(0) @binding(0) var<uniform> scene: Scene;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let p = (uv-0.5)*vec2f(scene.aspect,1.0);
  if (scene.wall != 0u) {
    let cut = abs(length(p)-0.31) < 0.023 && sin(atan2(p.y,p.x)*7.0+scene.time*0.25) < 0.35;
    return vec4f(select(0.0,1.0,cut));
  }
  let dir = vec2f(cos(scene.time*0.38),sin(scene.time*0.38));
  let pixel = fwidth(p.y);
  let a = clamp((0.047-length(p+0.17*dir))/pixel+0.5,0.0,1.0);
  let b = clamp((0.047-length(p-0.17*dir))/pixel+0.5,0.0,1.0);
  return vec4f(vec3f(11.0,1.3,0.18)*a + vec3f(0.08,4.0,12.0)*b,a+b);
}
