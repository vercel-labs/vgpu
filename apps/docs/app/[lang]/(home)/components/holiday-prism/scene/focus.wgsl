// Depth of field, faked from distance into the scene. Every draw into the scene
// target writes this value to the second attachment, and the glass pass turns it
// into a blur radius. Shared so the meshes, snow and smoke agree on what is sharp.

// 1 inside the focal band around the snowman, tree and cabin; falls toward 0 for
// the far hills and for anything close to the camera. `depth` is world Y.
export fn sharpness(depth: f32) -> f32 {
  let far = smoothstep(0.55, 2.4, depth);
  let near = 1.0 - smoothstep(-2.6, -1.0, depth);
  return 1.0 - max(far, near * 0.7);
}
