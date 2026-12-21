import { simplexNoise3Gradient } from "../simplex-noise/simplex-noise.wgsl";

// Pass a positive panel width or dial diameter in the same units as p.
export fn brushedGrainFrequency(width: f32) -> vec3f {
  return vec3f(192,192,6)/width;
}

// xy: cross-grain slope, z: depth slope, w: signed variation. Frequency
// changes spacing, not bump strength. The slow breakup axis affects w and
// the sampled slopes but does not add a slope along the brush strokes.
fn brushedGrainSample(q: vec3f, across: vec2f, frequency: vec3f, seed: u32) -> vec4f {
  let g = simplexNoise3Gradient(q*frequency,seed);
  return vec4f(across*g.x,g.y,g.w);
}

// Local XY plane, Z depth. The zero direction selects horizontal strokes.
export fn brushedGrainLinear(p: vec3f, along: vec2f, frequency: vec3f, seed: u32) -> vec4f {
  let len = length(along);
  let tangent = select(vec2f(1,0),along/max(len,1e-8),len>1e-8);
  let across = vec2f(-tangent.y,tangent.x);
  let q = vec3f(dot(p.xy,across),p.z,dot(p.xy,tangent));
  return brushedGrainSample(q,across,frequency,seed);
}

// Concentric strokes around local Z. Cartesian breakup avoids an angle seam.
export fn brushedGrainCircular(p: vec3f, frequency: vec3f, seed: u32) -> vec4f {
  let radius = length(p.xy);
  // Fade over one cross-grain interval, including zero frequency and the axis.
  let across = p.xy*(frequency.x/max(1.0,radius*frequency.x));
  return brushedGrainSample(vec3f(radius,p.z,p.y),across,frequency,seed);
}
