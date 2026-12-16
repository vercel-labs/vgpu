// Camera at the origin looking down -Z. Roof 1 m overhead, slats spaced along X.
export fn gustBoard(x:f32) -> f32 { return fract((x+.09)/.236); }
export fn gustSlat(p:vec2f) -> bool {
  let slats = gustBoard(p.x)<.79;
  let lintel = p.y>7.28 && p.y<7.68;
  return p.x<4.95 && p.y>1.6 && p.y<7.68 && (slats || lintel);
}
export fn gustHash(x:u32) -> f32 {
  var n = x*747796405u+2891336453u;
  n = ((n >> ((n>>28u)+4u)) ^ n)*277803737u;
  return f32((n>>22u)^n)/4294967296.0;
}
