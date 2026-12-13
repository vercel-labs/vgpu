// Horizontal bands use y; vertical bands use x. Two words per header.
export fn glyphBand(p: vec2f, bounds: vec4f, count: u32, axis: u32) -> u32 {
  let t = saturate((p-bounds.xy)/(bounds.zw-bounds.xy));
  let index = min(count-1u,u32(t[1u-axis]*f32(count)));
  return (axis*count+index)*2u;
}

export fn glyphCoverageStart() -> vec2f { return vec2f(0.0); }

// Eq. 1, with the conjugate form for the cancelling numerator. A double
// root contributes opposite equal fractions and can be omitted.
export fn glyphCoverageStep(sum: vec2f, axis: u32, p: vec2f, pixelsPerEm: vec2f,
                            a: vec2f, b: vec2f, c: vec2f) -> vec2f {
  let k = 1u-axis;
  let y = vec3f(a[k],b[k],c[k])-p[k];
  let positive = y > vec3f(0.0);
  if (all(positive) || !any(positive)) { return sum; }
  let q = y.x-2.0*y.y+y.z;
  let h = y.x-y.y;
  let disc = h*h-q*y.x;
  if (disc <= 0.0) { return sum; }
  let root = sqrt(disc);
  var value = sum;
  // Opposite endpoint signs select one crossing. Equal signs with a
  // different control sign select both. Never test a rounded t against 1.
  for (var i = 0u; i < 2u; i++) {
    if (positive.x != positive.z && positive.x != (i == 0u)) { continue; }
    let r = select(-root,root,i == 1u);
    var t: f32;
    if (h*r <= 0.0 && h != r) { t = y.x/(h-r); }
    else { t = (h+r)/q; }
    let x = mix(mix(a[axis],b[axis],t),mix(b[axis],c[axis],t),t)-p[axis];
    value[axis] += select(1.0,-1.0,i == 1u)*saturate(0.5+pixelsPerEm[axis]*x);
  }
  return value;
}

export fn glyphCoverage(sum: vec2f) -> f32 {
  return saturate(dot(abs(sum),vec2f(0.5)));
}
