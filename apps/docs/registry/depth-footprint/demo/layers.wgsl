@group(0) @binding(0) var<uniform> angle: f32;
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let q = pixel.xy / 38.0 - 1.0;
  let p = mat2x2f(cos(angle),sin(angle),-sin(angle),cos(angle))*q;
  let orbit = vec2f(p.x*.76-p.y*.65,p.x*.65+p.y*.76);
  let ring = abs(length(orbit * vec2f(1.06,3.4))-0.86) < .125;
  var z = select(1.0,.64,ring);
  if (length(p)<.5) { z = .38; }
  if (ring && orbit.y>0.0) { z = .16; }
  if (length(p-vec2f(-.57,-.51))<.105) { z = .16; }
  return vec4f(z);
}
