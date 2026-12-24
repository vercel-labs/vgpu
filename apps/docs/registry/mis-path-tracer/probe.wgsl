import { misPowerHeuristic, misPathTracerBounce, misRoulette, misLightPdf } from "./mis-path-tracer.wgsl";
import { misTurned } from "./scene.wgsl";
@group(0) @binding(0) var<storage,read_write> data: array<vec4f>;
@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) tid: vec3u) {
  let i = tid.x;
  let u = vec2f(f32(i)+.5,f32((i*31u)%64u)+.5)/64.;
  let bounce = misPathTracerBounce(vec3f(.6,0.,.8),vec3f(.7,.3,.1),select(0.,.65,i>=32u),u);
  data[4*i] = vec4f(bounce.direction,bounce.pdf);
  data[4*i+1] = vec4f(bounce.weight,misPowerHeuristic(u.x,u.y));
  data[4*i+2] = vec4f(misRoulette(vec3f(.4,.2,.1),u.x),misLightPdf(vec3f(0.,0.,4.),vec3f(0.,0.,2.),1u));
  // A stretch along x and a shear of y toward x, mirrored in every second row.
  let mirror = select(1.,-1.,(i & 1u) == 1u);
  let m = mat4x4f(vec4f(mirror*(1.+3.*u.x),0.,0.,0.),vec4f(u.y,1.,0.,0.),vec4f(0.,0.,1.,0.),vec4f(5.,6.,7.,1.));
  data[4*i+3] = vec4f(misTurned(m,vec3f(.6,0.,.8)),0.);
}
