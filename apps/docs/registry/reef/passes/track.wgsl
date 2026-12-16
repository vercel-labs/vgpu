import { ReefView } from "../reef.wgsl";
@group(0) @binding(0) var<uniform> camera: ReefView;
@group(0) @binding(1) var<storage,read> points: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> small: ReefView;
@group(0) @binding(3) var<storage,read_write> large: ReefView;
var<workgroup> partial: array<vec3f,128>;
// One workgroup keeps the camera centred without a per-frame host readback.
@compute @workgroup_size(128)
fn cs_main(@builtin(local_invocation_index) lane:u32) {
  let count = arrayLength(&points);
  var sum = vec3f(0);
  for (var j=lane;j<count;j+=128u) { sum+=points[j].xyz; }
  partial[lane]=sum;
  for (var stride=64u;stride>0u;stride/=2u) {
    workgroupBarrier();
    if (lane<stride) { partial[lane]+=partial[lane+stride]; }
  }
  if (lane==0u) {
    let centre=partial[0]/f32(count);
    let follow=select(0.73,1.0,camera.size.x<camera.size.y);
    let shift=(centre-vec3f(15,6,14))*vec3f(follow,0.68,0.42);
    var v=camera;
    v.eye+=shift;
    // Following the school must not take the eye under the sand.
    v.eye.y=max(v.eye.y,0.8);
    v.focus+=shift;
    small=v;
    v.large=1u;
    large=v;
  }
}
