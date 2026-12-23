export struct Lamp { centre: vec3f, u: vec3f, v: vec3f, colour: vec3f }
// Point `i` of 16 spread over the lamp.
export fn lampAt(lamp: Lamp, i: u32, shift: vec2f) -> vec3f {
  let s = fract(shift + f32(i) * vec2f(0.7548776662, 0.5698402910)) - 0.5;
  return lamp.centre + s.x * lamp.u + s.y * lamp.v;
}
// What reaches a surface facing `n` from a point of the lamp `to` away. It shines from one side only.
export fn lampShare(lamp: Lamp, to: vec3f, n: vec3f) -> f32 {
  let d2 = dot(to, to);
  let l = to * inverseSqrt(d2);
  return max(dot(n, l), 0.0) * max(-dot(cross(lamp.v, lamp.u), l), 0.0) / d2;
}
