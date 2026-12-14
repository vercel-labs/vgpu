@group(0) @binding(0) var<uniform> view: vec4f;
struct Sample { @location(0) color: vec4f, @location(1) velocity: vec2f, @location(2) depth: f32 }
@fragment fn fs_main(@builtin(position) p: vec4f) -> Sample {
  let q = (p.xy-0.5*view.xy)/view.y;
  let track = q.y + 0.29*q.x;
  let lane = floor(track*18.0);
  let speed = 0.3 + 0.8*fract(lane*0.441);
  let x = q.x - speed*view.z + lane*lane*0.15;
  let cell = floor(x*3.0);
  let uv = vec2f((fract(x*3.0)-0.5)*6.0,fract(track*18.0)-0.5);
  let r = length(uv);
  let hot = fract(0.37*lane+0.83*cell)>0.48;
  let tint = select(vec3f(0.015,0.42,1.0),vec3f(1,0.09,0.012),hot);
  let base = vec3f(0.003,0.007,0.025) + tint*0.014*exp(-abs(uv.y)*8.0);
  if (r>0.33) { return Sample(vec4f(base,1),vec2f(0),12); }
  let light = tint*(0.5+speed)+vec3f(0.95,0.83,0.61)*exp(-60.0*r*r);
  return Sample(vec4f(light,1),vec2f(1,-0.29)*speed*view.y/48.0,1);
}
