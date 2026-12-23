// A box around a group of lights. link holds the index of the second child, the
// first one follows its parent; or, with the top bit set, the light in this leaf.
export struct LightTreeNode { low: vec3f, power: f32, high: vec3f, link: u32 }
export const LIGHT_TREE_LEAF = 0x80000000u;

// At most how much a box of lights can add at a point facing along normal. Never
// zero for a box with a light that could reach it, so nothing is missed.
export fn lightTreeImportance(node: LightTreeNode, point: vec3f, normal: vec3f) -> f32 {
  let half = .5*(node.high-node.low);
  let to = node.low+half-point;
  let radius = dot(half,half);
  let distance = dot(to,to);
  if (distance <= radius) { return node.power/max(radius,1e-12); }
  // Tilt the direction to the centre toward the normal by the angle the box fills.
  let facing = dot(normal,to)*inverseSqrt(distance);
  let spread = radius/distance;
  let wide = sqrt(1.-spread);
  let bound = select(facing*wide+sqrt(max(0.,(1.-facing*facing)*spread)),1.,facing >= wide);
  return node.power*max(bound,0.)/distance;
}

// Walk down from the root. index is the node to read next, chance how likely the
// walk was to come here, and u what is left of the random number, uniform again.
export struct LightTreeWalk { index: u32, chance: f32, u: f32, light: u32, done: bool }
export fn lightTreeStart(u: f32) -> LightTreeWalk { return LightTreeWalk(0u,1.,u,0u,false); }

// Give it the node at walk.index and both its children. For a leaf the children are ignored.
export fn lightTreeStep(walk: LightTreeWalk, node: LightTreeNode, first: LightTreeNode, second: LightTreeNode,
                        point: vec3f, normal: vec3f) -> LightTreeWalk {
  var w = walk;
  if ((node.link & LIGHT_TREE_LEAF) != 0u) {
    w.light = node.link & ~LIGHT_TREE_LEAF;
    w.done = true;
    return w;
  }
  let a = lightTreeImportance(first,point,normal);
  let b = lightTreeImportance(second,point,normal);
  if (a+b <= 0.) {
    w.chance = 0.;
    w.done = true;
    return w;
  }
  let share = a/(a+b);
  if (w.u < share) {
    w.index = walk.index+1u;
    w.chance *= share;
    w.u /= share;
  } else {
    w.index = node.link;
    w.chance *= 1.-share;
    w.u = (w.u-share)/max(1.-share,1e-12);
  }
  w.u = clamp(w.u,0.,.99999994);
  return w;
}

// The chance of one known light. path is its entry from buildLightTree: one bit per
// level, lowest first, set where the light is in the second child.
export fn lightTreeFollow(walk: LightTreeWalk, node: LightTreeNode, first: LightTreeNode, second: LightTreeNode,
                          point: vec3f, normal: vec3f, turn: bool) -> LightTreeWalk {
  var w = walk;
  if ((node.link & LIGHT_TREE_LEAF) != 0u) {
    w.light = node.link & ~LIGHT_TREE_LEAF;
    w.done = true;
    return w;
  }
  let a = lightTreeImportance(first,point,normal);
  let b = lightTreeImportance(second,point,normal);
  w.index = select(walk.index+1u,node.link,turn);
  w.chance = select(0.,w.chance*select(a,b,turn)/max(a+b,1e-30),a+b > 0.);
  w.done = w.chance <= 0.;
  return w;
}
