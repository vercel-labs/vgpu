// Carry what the last frames learned over to buffers of another size, so a change of resolution
// goes unnoticed.
struct Sizes { old: vec2f, now: vec2f }
@group(0) @binding(0) var<uniform> sizes: Sizes;
@group(0) @binding(1) var first: texture_2d<f32>;
@group(0) @binding(2) var second: texture_2d<f32>;
@group(0) @binding(3) var third: texture_2d<f32>;
@group(0) @binding(4) var linear: sampler;

fn nearest(position: vec4f) -> vec2i { return clamp(vec2i(position.xy * sizes.old / sizes.now), vec2i(0), vec2i(sizes.old) - 1); }
struct Three { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f }

// The alpha of the settled picture counts frames, which must not be blended.
@fragment fn picture(@builtin(position) position: vec4f) -> @location(0) vec4f {
  return vec4f(textureSampleLevel(first, linear, position.xy / sizes.now, 0.0).rgb, textureLoad(first, nearest(position), 0).a);
}
@fragment fn one(@builtin(position) position: vec4f) -> @location(0) vec4f { return textureLoad(first, nearest(position), 0); }
@fragment fn three(@builtin(position) position: vec4f) -> Three { let p = nearest(position); return Three(textureLoad(first, p, 0), textureLoad(second, p, 0), textureLoad(third, p, 0)); }
