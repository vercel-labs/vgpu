// Depth is water height minus bed height. All lengths are in the same units.
export struct ShorelineOptions { wetHeight: f32, surfDepth: f32, spacing: f32, speed: f32 }
export struct ShorelineMask { water: f32, wet: f32, foam: f32 }

// Positive speed moves a constant phase towards shallower water.
export fn shorelinePhase(o: ShorelineOptions, time: f32, offset: f32) -> f32 {
  return min(fract(time * o.speed / o.spacing + offset), 0.99999994);
}

// The mean of cos^4 over a cycle is 3/8. Remove unresolved contrast rather
// than extinguishing the surf when one pixel covers several breakers.
export fn shorelineCrest(cycles: f32, span: f32) -> f32 {
  // Harmonic k reaches Nyquist at span = 1/(2k).
  let a = 6.28318530718 * fract(cycles);
  let fundamental = 1.0 - smoothstep(0.0,0.5,span);
  let second = 1.0 - smoothstep(0.0,0.25,span);
  return 0.375 + 0.5*cos(a)*fundamental + 0.125*cos(2.0*a)*second;
}

export fn shorelineMask(o: ShorelineOptions, depth: f32, footprint: f32, phase: f32) -> ShorelineMask {
  var water = step(0.0,depth);
  if (footprint > 0.0) { water = smoothstep(-0.5,0.5,depth/footprint); }
  let wet = smoothstep(-o.wetHeight-0.5*footprint,0.5*footprint,depth);
  let fringe = 1.0-smoothstep(0.0,o.surfDepth,depth);
  let crest = shorelineCrest(depth/o.spacing+phase,footprint/o.spacing);
  return ShorelineMask(water, wet, water*fringe*crest);
}
