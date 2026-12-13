import { sdfSphere } from "../sdf-operators/sdf-operators.wgsl";
// Replace this body or import your field here, not in the entry shader.
export fn sphereTracingScene(p: vec3f) -> f32 { return sdfSphere(p, 1.0); }
