struct Shrink { encoded: u32 }
@group(0) @binding(0) var above: texture_2d_array<f32>;
@group(0) @binding(1) var below: texture_storage_2d_array<rgba8unorm,write>;
@group(0) @binding(2) var<uniform> shrink: Shrink;

fn read(q: vec2i, layer: u32) -> vec4f {
  let c = textureLoad(above,min(q,vec2i(textureDimensions(above))-1),layer,0);
  if (shrink.encoded == 0u) { return c; }
  return vec4f(select(c.rgb/12.92,pow((c.rgb+.055)/1.055,vec3f(2.4)),c.rgb > vec3f(.04045)),c.a);
}

// Average four texels. Colours are averaged as light, not as stored numbers.
@compute @workgroup_size(8,8,1) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(below)) || id.z >= textureNumLayers(below)) { return; }
  let q = vec2i(id.xy)*2;
  var c = .25*(read(q,id.z)+read(q+vec2i(1,0),id.z)+read(q+vec2i(0,1),id.z)+read(q+vec2i(1,1),id.z));
  if (shrink.encoded != 0u) {
    c = vec4f(select(12.92*c.rgb,1.055*pow(c.rgb,vec3f(1./2.4))-.055,c.rgb > vec3f(.0031308)),c.a);
  }
  textureStore(below,id.xy,id.z,c);
}
