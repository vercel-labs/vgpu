struct View { aspect: f32, time: f32 }
@group(0) @binding(0) var<uniform> view: View;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let p = (uv - 0.5) * vec2f(view.aspect,1.0);
  var d = 1.0;
  for (var i = 0; i < 7; i++) {
    let t = f32(i) * 0.9 + view.time * 0.12;
    let centre = vec2f(0.41*cos(t),0.21*sin(2.0*t+0.6));
    d = min(d, length(p-centre) - (0.092+0.06*sin(3.0*t)));
  }
  return vec4f(select(0.0,1.0,d < 0.0));
}
