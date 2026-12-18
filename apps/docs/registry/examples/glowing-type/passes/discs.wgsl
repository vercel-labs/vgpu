struct Discs { first: vec2f, second: vec2f, radius: f32 }
@group(0) @binding(0) var<uniform> discs: Discs;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let d = min(distance(pos.xy,discs.first)-discs.radius,distance(pos.xy,discs.second)-0.68*discs.radius);
  return vec4f(1.0-smoothstep(-0.6,0.6,d),d,0.0,1.0);
}
