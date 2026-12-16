// Camera at the origin looking down -Z. Roof 1 m overhead, slats spaced along X.
export fn gustSlat(p:vec2f) -> bool {
  let near = p.y>1.6 && p.y<4.15 && (fract((p.x-.04)/.36)<.61 || p.y>3.92);
  // The outer laths flare out in plan from the sunny corner of the canopy.
  let fan = atan2(p.y*.333-p.x,max(.001,p.y*.247-1.));
  let far = p.y>4.1 && p.y<6.5 && (fract(fan*7.5)<.66 || p.y>6.35);
  return (p.x<.86 && near) || (p.x<1.23 && far);
}
export fn gustHash(x:u32) -> f32 {
  var n = x*747796405u+2891336453u;
  n = ((n >> ((n>>28u)+4u)) ^ n)*277803737u;
  return f32((n>>22u)^n)/4294967296.0;
}
