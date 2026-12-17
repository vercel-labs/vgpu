// Depth is water height minus bed height. All lengths are in the same units.
export struct ShorelineOptions { wetHeight: f32, surfDepth: f32 }
export struct ShorelineMask { water: f32, wet: f32, foam: f32 }

// Foam is coverage inside the water mask, not a displacement.
export fn shorelineMask(o: ShorelineOptions, depth: f32, footprint: f32) -> ShorelineMask {
  var water = step(0.0,depth);
  if (footprint > 0.0) { water = smoothstep(-0.5,0.5,depth/footprint); }
  let wet = smoothstep(-o.wetHeight-0.5*footprint,0.5*footprint,depth);
  let fringe = 1.0-smoothstep(0.0,o.surfDepth,depth);
  return ShorelineMask(water, wet, water*fringe);
}
