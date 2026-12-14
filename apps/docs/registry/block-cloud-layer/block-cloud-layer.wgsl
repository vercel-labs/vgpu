import { rayAabbSlabs, rayInverseDirection } from "../ray-primitive-intersections/ray-primitive-intersections.wgsl";
export struct BlockCloudLayerBox { center: vec3f, halfSize: vec3f, velocity: vec3f }
export struct BlockCloudLayerState {
  origin: vec3f, direction: vec3f, inverse: vec3f, time: f32,
  hit: bool, distance: f32, normal: vec3f,
}
export fn blockCloudLayerStart(origin: vec3f, direction: vec3f, time: f32, limit: f32) -> BlockCloudLayerState {
  return BlockCloudLayerState(origin,direction,rayInverseDirection(direction),time,false,limit,vec3f(0));
}
export fn blockCloudLayerStep(state: BlockCloudLayerState, box: BlockCloudLayerBox) -> BlockCloudLayerState {
  var s = state;
  let p = s.origin-(box.center+s.time*box.velocity);
  let parallel = s.direction==vec3f(0);
  if (any(parallel & (abs(p)>box.halfSize))) { return s; }
  // A ray on a parallel face has no finite bound on that axis.
  let local = select(p,vec3f(0),parallel);
  let range = rayAabbSlabs(local,s.inverse,vec2f(-1e30,s.distance),-box.halfSize,box.halfSize);
  if (range.x<0.0 || range.x>range.y || (s.hit && range.x>=s.distance)) { return s; }
  let near = (-sign(s.direction)*box.halfSize-local)*s.inverse;
  let entry = select(near,vec3f(-1e30),parallel);
  var axis = 0u;
  if (entry.y>entry.x) { axis=1u; }
  if (entry.z>entry[axis]) { axis=2u; }
  s.normal=vec3f(0);
  s.normal[axis]=-sign(s.direction[axis]);
  s.distance=range.x;
  s.hit=true;
  return s;
}
export fn blockCloudLayerLight(normal: vec3f, toSun: vec3f, shade: vec3f, lit: vec3f) -> vec3f {
  return mix(shade,lit,saturate(dot(normal,toSun)));
}

// Trace both sides of each silhouette. Independent nearest hits also resolve
// transitions between touching faces without fading through to the sky.
export fn blockCloudLayerSample(origin:vec3f, direction:vec3f, dx:vec3f, dy:vec3f, time:f32, limit:f32, tap:u32) -> BlockCloudLayerState {
  let q=array<vec2f,4>(vec2f(-3,-1),vec2f(1,-3),vec2f(3,1),vec2f(-1,3))[tap];
  return blockCloudLayerStart(origin,normalize(direction+(dx*q.x+dy*q.y)*.125),time,limit);
}
