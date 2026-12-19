struct Display { count: u32 }
@group(0) @binding(0) var<uniform> display: Display;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var s1: texture_2d<f32>;
@group(0) @binding(3) var s2: texture_2d<f32>;
@group(0) @binding(4) var s3: texture_2d<f32>;
@group(0) @binding(5) var s4: texture_2d<f32>;
@group(0) @binding(6) var s5: texture_2d<f32>;
@group(0) @binding(7) var s6: texture_2d<f32>;
@group(0) @binding(8) var s7: texture_2d<f32>;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  var sum = textureLoad(src,p,0).rgb;
  let count = display.count;
  if (count == 0u) { return vec4f(sum,1); } // None is already display encoded.
  // Fixed summation order, excluding stale phases during warm-up after a cut.
  if (count > 1u) { sum += textureLoad(s1,p,0).rgb; }
  if (count > 2u) { sum += textureLoad(s2,p,0).rgb; }
  if (count > 3u) { sum += textureLoad(s3,p,0).rgb; }
  if (count > 4u) { sum += textureLoad(s4,p,0).rgb; }
  if (count > 5u) { sum += textureLoad(s5,p,0).rgb; }
  if (count > 6u) { sum += textureLoad(s6,p,0).rgb; }
  if (count > 7u) { sum += textureLoad(s7,p,0).rgb; }
  return vec4f(sqrt(sum / f32(count)),1);
}
