@group(0) @binding(0) var<uniform> phase: f32;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) f32 {
  let q = (p.xy-vec2f(256,168))/vec2f(20,10);
  let arch = length(vec2f(q.x,min(q.y,0.0)));
  let wall = abs(q.x)<9.0 && arch>4.3 && q.y > -9.5+1.4*sin(phase);
  return select(1.0,0.25,wall);
}
