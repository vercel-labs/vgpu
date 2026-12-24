struct Show { width: u32 }
@group(0) @binding(0) var<storage,read> mean: array<vec4f>;
@group(0) @binding(1) var picture: texture_storage_2d<rgba16float,write>;
@group(0) @binding(2) var<uniform> show: Show;
@compute @workgroup_size(8,8) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(picture))) { return; }
  textureStore(picture,id.xy,vec4f(min(mean[id.x+id.y*show.width].rgb,vec3f(6e4)),1.));
}
