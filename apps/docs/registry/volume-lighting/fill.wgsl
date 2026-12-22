// Two glowing balls in even fog, for the tests: position in box units (0 to 1), radius, colour, fog.
struct Fill { a: vec4f, b: vec4f, colourA: vec3f, fog: f32, colourB: vec3f, pad: f32 }
@group(0) @binding(0) var<uniform> fill: Fill;
@group(0) @binding(1) var medium: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = textureDimensions(medium);
  if (any(id >= n)) { return; }
  let p = (vec3f(id) + 0.5) / vec3f(n);
  let glow = fill.colourA * f32(length(p - fill.a.xyz) < fill.a.w) + fill.colourB * f32(length(p - fill.b.xyz) < fill.b.w);
  textureStore(medium, id, vec4f(glow, fill.fog));
}
