@group(0) @binding(0) var<uniform> mode: u32;
struct Sample { @location(0) color: vec4f, @location(1) velocity: vec2f, @location(2) z: f32 }
@fragment fn fs_main(@builtin(position) p: vec4f) -> Sample {
  let x = u32(p.x)%81u;
  let y = u32(p.y)%35u;
  let moving = x>=32u && x<59u;
  var v = select(vec2f(0),vec2f(12,0),moving);
  var z = select(select(6.0,0.5,x>=59u),1.0,moving);
  if (mode == 1u) { v = vec2f(0); }
  if (mode == 2u) { v = select(vec2f(0,5),vec2f(0,22),y==34u); }
  if (mode == 3u) { v = select(vec2f(8,3),vec2f(-11,5),moving); }
  if (mode>=4u) { z = select(1.0,select(1.02,1.08,mode==5u),moving); }
  return Sample(vec4f(select(0.0,1.0,moving),f32(y)/64.0,f32(x)/128.0,1),v,z);
}
