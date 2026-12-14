@group(0) @binding(0) var<uniform> side: f32;
// Two posts, projected obliquely toward the right of the ground plane.
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) f32 {
  let uv = p.xy/side;
  let h1 = clamp((uv.x-0.12)/0.47,0.0,1.0);
  let h2 = clamp((uv.x-0.40)/0.28,0.0,1.0);
  var z = 1.0;
  if (uv.x>=0.40 && uv.x<0.86 && abs(uv.y-0.57-0.10*h2)<0.105) { z=0.79; }
  if (uv.x>=0.12 && uv.x<0.73 && abs(uv.y-0.46-0.17*h1)<0.092) { z=0.125; }
  return z;
}
