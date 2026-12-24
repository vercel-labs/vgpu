import { LightTreeNode, LIGHT_TREE_LEAF, lightTreeStart, lightTreeStep, lightTreeFollow } from "./light-tree.wgsl";
struct Query { point: vec3f, u: f32, normal: vec3f, light: u32 }
struct Answer { light: u32, chance: f32, left: f32, followed: f32 }
@group(0) @binding(0) var<storage,read> nodes: array<LightTreeNode>;
@group(0) @binding(1) var<storage,read> paths: array<u32>;
@group(0) @binding(2) var<storage,read> queries: array<Query>;
@group(0) @binding(3) var<storage,read_write> answers: array<Answer>;
fn second(n: LightTreeNode) -> u32 { return select(n.link,0u,(n.link & LIGHT_TREE_LEAF) != 0u); }
@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&queries)) { return; }
  let q = queries[id.x];
  var w = lightTreeStart(q.u);
  while (!w.done) {
    let n = nodes[w.index];
    w = lightTreeStep(w,n,nodes[w.index+1u],nodes[second(n)],q.point,q.normal);
  }
  var f = lightTreeStart(0.);
  for (var level = 0u; !f.done; level++) {
    let n = nodes[f.index];
    f = lightTreeFollow(f,n,nodes[f.index+1u],nodes[second(n)],q.point,q.normal,((paths[w.light] >> min(level,31u)) & 1u) != 0u);
  }
  answers[id.x] = Answer(w.light,w.chance,w.u,f.chance);
}
