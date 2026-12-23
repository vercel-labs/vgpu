@group(0) @binding(0) var image: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f { return textureLoad(image, vec2i(pos.xy), 0); }
