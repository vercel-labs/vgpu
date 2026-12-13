import { Bruneton, brunetonSky } from "../bruneton.wgsl";
@group(0) @binding(0) var<uniform> air: Bruneton;
@group(0) @binding(1) var molecular: texture_2d<f32>;
@group(0) @binding(2) var aerosol: texture_2d<f32>;
@group(0) @binding(3) var multiple: texture_2d<f32>;
@group(0) @binding(4) var samp: sampler;
@group(0) @binding(5) var transmittance: texture_2d<f32>;
@group(0) @binding(6) var<uniform> camera: vec2f;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let screen=(uv-.5)*vec2f(camera.x,-1.);
  let eye=vec3f(0.,6380.,0.);
  let v=normalize(vec3f(1.,-.038+.28*screen.y,.28*screen.x));
  let sun=normalize(vec3f(1.,-.073+.065*sin(camera.y*.16),.092));
  let sky=brunetonSky(air,molecular,aerosol,multiple,transmittance,samp,eye,v,sun);
  let disk=1.-smoothstep(.0044,.0049,length(v-sun));
  let light=sky.radiance+sky.transmittance*disk*15000.;
  return vec4f(pow(1.-exp(-light*22.),vec3f(1./2.2)),1.);
}
