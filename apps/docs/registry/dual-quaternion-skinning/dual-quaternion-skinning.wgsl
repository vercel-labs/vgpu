// Kavan et al., §3.3. Hamilton products, scalar last.
export struct DualQuaternion { real: vec4f, dual: vec4f }

export fn dualQuaternionBlend(joints: array<DualQuaternion, 4>, weights: vec4f) -> DualQuaternion {
  let w = max(weights, vec4f(0));
  var anchor = 0u;
  for (var i = 1u; i < 4u; i++) {
    if (w[i] > w[anchor]) { anchor = i; }
  }
  if (w[anchor] == 0.0) { return DualQuaternion(vec4f(0,0,0,1), vec4f(0)); }
  var a = vec4f(0);
  var b = vec4f(0);
  for (var i = 0u; i < 4u; i++) {
    let opposite = dot(joints[anchor].real, joints[i].real) < 0.0;
    let weight = select(w[i], -w[i], opposite) / w[anchor];
    a += joints[i].real * weight;
    b += joints[i].dual * weight;
  }
  let scale = inverseSqrt(dot(a, a));
  let r = a * scale;
  return DualQuaternion(r, (b - r * dot(r, b)) * scale);
}

export fn dualQuaternionNormal(q: DualQuaternion, n: vec3f) -> vec3f {
  return n + 2.0 * cross(q.real.xyz, cross(q.real.xyz, n) + q.real.w * n);
}

export fn dualQuaternionTransform(q: DualQuaternion, p: vec3f) -> vec3f {
  let r = q.real;
  let d = q.dual;
  return dualQuaternionNormal(q, p) + 2.0 * (r.w*d.xyz - d.w*r.xyz + cross(r.xyz, d.xyz));
}
