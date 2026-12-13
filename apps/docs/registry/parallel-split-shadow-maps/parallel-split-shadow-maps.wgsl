export struct ParallelSplitShadowChoice { index: u32, next: u32, weight: f32 }

// Ends are positive forward distances, not depth-buffer values.
export fn parallelSplitShadowSelect(depth: f32, near: f32, ends: vec4f, count: u32) -> ParallelSplitShadowChoice {
  var start = near;
  for (var i = 0u; i + 1u < count; i++) {
    if (depth < ends[i]) {
      let width = 0.1 * (ends[i] - start);
      let weight = saturate((depth - (ends[i] - width)) / width);
      return ParallelSplitShadowChoice(i, i + 1u, weight);
    }
    start = ends[i];
  }
  return ParallelSplitShadowChoice(count - 1u, count - 1u, 0.0);
}

export fn parallelSplitShadowBlend(choice: ParallelSplitShadowChoice, a: f32, b: f32) -> f32 {
  return mix(a,b,choice.weight);
}

// Orthographic matrices from parallelSplitShadowSplits have homogeneous w=1.
export fn parallelSplitShadowCoord(matrix: mat4x4f, world: vec3f) -> vec3f {
  let p = matrix * vec4f(world,1);
  return vec3f(vec2f(0.5)+p.xy*vec2f(0.5,-0.5),p.z);
}
export fn parallelSplitShadowInside(coord: vec3f) -> bool {
  return all(coord>=vec3f(0)) && all(coord<=vec3f(1));
}
