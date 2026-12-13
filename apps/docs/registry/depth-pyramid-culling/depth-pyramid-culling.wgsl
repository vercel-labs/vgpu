// Inclusive top-left and bottom-right pixels; nearest depth in [0,1].
export struct DepthPyramidBounds { rect: vec4f, nearest: f32 }

export fn depthPyramidVisible(bounds: DepthPyramidBounds, depths: vec4f) -> bool {
  return any(depths >= vec4f(bounds.nearest));
}
