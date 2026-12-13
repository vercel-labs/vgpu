struct Prism { size: vec2f, angle: f32 }
@group(0) @binding(0) var<uniform> prism: Prism;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = (pos.xy - prism.size*0.5) / prism.size.y;
  var colour = vec3f(0.018,0.026,0.085);
  for (var i = 0; i < 26; i++) {
    let t = f32(i)/26.0;
    let phase = 0.8 + t * 2.25 + prism.angle;
    let dir = vec2f(cos(phase),sin(phase));
    let v = p - vec2f(0.92*t - 0.46,0.11*cos(5.2*t));
    let q = abs(vec2f(dot(v,dir),dot(v,vec2f(-dir.y,dir.x))));
    let d = max(q.x,q.y) - 0.235;
    let dye = mix(vec3f(0.023,0.83,0.85),vec3f(1.0,0.145,0.48),smoothstep(0.15,0.8,t));
    if (abs(d) < 0.015) {
      colour = dye * (0.65 + 0.3 * cos(d*170.0));
      if (abs(d+0.008) < 0.0013) { colour = vec3f(0.95,0.88,1); }
    } else {
      colour += 0.072*dye*exp(-26.0*abs(d));
    }
  }
  return vec4f(colour,1.0);
}
