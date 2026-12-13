import { sdfSphere } from "../sdf-operators/sdf-operators.wgsl";
// Import the scene here. A function in the entry module is not visible from this module.
export fn sdfShadowScene(p: vec3f) -> f32 {
  return sdfSphere(p - vec3f(0,2,0), 1.0);
}
