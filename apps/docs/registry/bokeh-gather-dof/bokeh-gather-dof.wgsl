/** Signed radius in pixels. Depth and focus are positive axial distances in metres. */
export fn bokehGatherDofCoc(depth: f32, focus: f32, scale: f32, limit: f32) -> f32 {
  return clamp(scale * (1.0 - focus / depth), -limit, limit);
}

/** Fold into the sector about the nearest side normal. Offset points from source to receiver. */
export fn bokehGatherDofDistance(offset: vec2f, blades: f32) -> f32 {
  let r = length(offset);
  if (blades == 0.0 || r == 0.0) { return r; }
  let halfAngle = 3.14159265 / blades;
  let sector = atan2(offset.y, offset.x) / (2.0 * halfAngle);
  return r * cos((sector - round(sector)) * 2.0 * halfAngle) / cos(halfAngle);
}

/** Perspective device depth in [0,1], finite positive clip planes in metres.
 * For reversed depth, pass 1.0 - deviceDepth. */
export fn bokehGatherDofLinearDepth(deviceDepth: f32, nearPlane: f32, farPlane: f32) -> f32 {
  return 1.0 / mix(1.0 / nearPlane, 1.0 / farPlane, deviceDepth);
}
