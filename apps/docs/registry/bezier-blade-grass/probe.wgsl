import { bezierBladeWind, bezierBladeValidate, bezierBladeForces, bezierBladePoint, bezierBladeTangent, bezierBladeShadingNormal, bezierBladeTaper, bezierBladeRootOcclusion, bezierBladeOrientationVisible, bezierBladeDistanceVisible, bezierBladeFrustumVisible } from "./bezier-blade-grass.wgsl";
@group(0) @binding(0) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(64)
fn probe(@builtin(global_invocation_id) id: vec3u) {
  let i = 6u * id.x;
  let t = f32(id.x) / 63.0;
  let tip = vec3f(t, 1.0 - 1.3*t, 0.25);
  let c = bezierBladeValidate(tip, 1.0);
  let axis = vec3f(1, 0, 0);
  let tangent = bezierBladeTangent(c.middle, c.tip, t);
  let outside = vec4f(2,0,0,1);
  result[i] = vec4f(c.tip, c.middle.y);
  result[i+1u] = vec4f(bezierBladeForces(tip, 1, axis, vec3f(-1,0,0.5), 4.0), bezierBladeTaper(t));
  result[i+2u] = vec4f(bezierBladePoint(c.middle, c.tip, t), bezierBladeRootOcclusion(t));
  result[i+3u] = vec4f(tangent, f32(bezierBladeOrientationVisible(normalize(tip), axis)));
  result[i+4u] = vec4f(bezierBladeShadingNormal(tangent, axis), f32(bezierBladeDistanceVisible(3, 10, t)));
  result[i+5u] = vec4f(
    f32(bezierBladeFrustumVisible(outside, vec4f(0,0,t-0.5,1), outside, 0.0)),
    f32(bezierBladeFrustumVisible(outside, vec4f(0,0,0,-0.01), outside, 0.05)),
    f32(bezierBladeFrustumVisible(outside, vec4f(1.02,0,0,1), outside, 0.05)),
    bezierBladeWind(vec3f(0.6,0.8,0), 1, vec3f(-1,0,0)).x);
}
