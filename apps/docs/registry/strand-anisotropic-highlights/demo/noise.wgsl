// One texel per fibre, fixed along its length: shift, pigment and sparkle.
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let seed = fract(p.x * vec3f(0.1031, 0.1137, 0.1379));
  let v = seed + dot(seed, seed.yzx + 31.7);
  return vec4f(fract((v + v.yzx) * v.zxy), 1);
}
