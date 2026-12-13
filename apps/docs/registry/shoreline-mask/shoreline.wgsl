// Depth is water height minus bed height. All lengths are in the same units.
export struct ShorelineOptions { wetHeight: f32, surfDepth: f32, spacing: f32, speed: f32 }
export struct ShorelineMask { water: f32, wet: f32, foam: f32 }

// Positive speed moves a constant phase towards shallower water.
export fn shorelinePhase(o: ShorelineOptions, time: f32, offset: f32) -> f32 {
  return fract(time * o.speed / o.spacing + offset);
}

// The mean of cos^4 over a cycle is 3/8. Remove unresolved contrast rather
// than extinguishing the surf when one pixel covers several breakers.
export fn shorelineCrest(cycles: f32, span: f32) -> f32 {
  let c = cos(3.14159265359 * fract(cycles));
  return mix(c*c*c*c, 0.375, smoothstep(0.0,1.0,span));
}

export fn shorelineMask(o: ShorelineOptions, depth: f32, footprint: f32, phase: f32) -> ShorelineMask {
  var water = step(0.0,depth);
  if (footprint > 0.0) { water = smoothstep(-0.5,0.5,depth/footprint); }
  let wet = smoothstep(-o.wetHeight,0.0,depth);
  let fringe = 1.0-smoothstep(0.0,o.surfDepth,depth);
  let crest = shorelineCrest(depth/o.spacing+phase,footprint/o.spacing);
  return ShorelineMask(water, wet, water*fringe*crest);
}
