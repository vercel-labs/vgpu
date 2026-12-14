import { Bruneton, brunetonSky } from "../bruneton.wgsl";
@group(0) @binding(0) var<uniform> air: Bruneton;
@group(0) @binding(1) var molecular: texture_2d<f32>;
@group(0) @binding(2) var aerosol: texture_2d<f32>;
@group(0) @binding(3) var multiple: texture_2d<f32>;
@group(0) @binding(4) var samp: sampler;
@group(0) @binding(5) var transmittance: texture_2d<f32>;
@group(0) @binding(6) var<uniform> camera: vec2f;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  // A near-tangent camera 420 km up. Only atmospheric light, no surface shading.
  let screen=(uv-.5)*vec2f(camera.x,-1.);
  let eye=vec3f(0.,6780.,0.);
  let pitch=-.36;
  let y=.32*(screen.y+.23*screen.x);
  let v=normalize(vec3f(cos(pitch)-sin(pitch)*y,sin(pitch)+cos(pitch)*y,.32*screen.x));
  let sun=normalize(vec3f(.68,-.245+.11*sin(camera.y*.16),.73));
  let sky=brunetonSky(air,molecular,aerosol,multiple,transmittance,samp,eye,v,sun);
  return vec4f(pow(1.-exp(-sky.radiance*45.),vec3f(1./2.2)),1.);
}
