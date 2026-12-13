@group(0) @binding(0) var<uniform> side: f32;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) f32 {
  let uv = p.xy/side;
  let q = uv - vec2f(0.5,0.54);
  let arch = length(vec2f(q.x,min(q.y,0.0)));
  let pillar = abs(fract((uv.x+0.012)*14.0)-0.5) < 0.13;
  let rail = abs(q.y-0.101)<0.007;
  var z = select(1.0,0.5,arch > 0.245 || (pillar && q.y > 0.1) || rail);
  if ((arch > 0.28 && arch < 0.30) || distance(q,vec2f(0.09,-0.07))<0.064) { z=0.125; }
  return z;
}
