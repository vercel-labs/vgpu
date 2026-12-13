// Test fixture: a depth map with an occluder over its top-left quadrant (depth 0.4) and nothing
// elsewhere (1), so that both axes of the map matter. Drawn into the depth attachment through frag_depth. Not installed.
struct Out { @location(0) color: vec4f, @builtin(frag_depth) depth: f32 }
struct Fixture { width: f32, _pad0: f32, _pad1: f32, _pad2: f32 }
@group(0) @binding(0) var<uniform> fixture: Fixture;
@fragment fn fs_main(@builtin(position) p: vec4f) -> Out {
  var o: Out;
  o.color = vec4f(0.0);
  o.depth = select(1.0, 0.4, p.x < 0.5 * fixture.width && p.y < 0.5 * fixture.width);
  return o;
}
