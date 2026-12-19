import { rainBead } from "../after-rain.wgsl";
struct Pane { aspect: f32, zoom: f32, depthOnly: f32 }
@group(0) @binding(0) var<uniform> pane: Pane;
@group(0) @binding(1) var coast: texture_2d<f32>;
@group(0) @binding(2) var linear: sampler;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let axis = vec2f(pane.aspect,1.);
  let p = (uv-0.5)*axis / pane.zoom;
  let bead = rainBead(p);
  if (pane.depthOnly > 0.) { return vec4f(select(200.,0.55,bead.z<1.)); }
  let scene = textureSampleLevel(coast,linear,uv,0.).rgb;
  if (bead.z >= 1.) { return vec4f(scene,1.); }
  // Inverted image inside the bead and a small specular lobe at the lip.
  let offset = bead.xy / axis;
  let refracted = textureSampleLevel(coast,linear,0.5-offset*0.74,0.).rgb;
  let rim = smoothstep(0.7,1.,bead.z);
  let glint = exp(-190.*dot(bead.xy+vec2f(0.32,0.58),bead.xy+vec2f(0.32,0.58)));
  let caustic = smoothstep(0.5,0.85,bead.z)*max(bead.y,0.);
  let light = vec3f(1.,0.61,0.28)*(glint*1.1 + caustic*0.18);
  let wet = mix(refracted*0.74,scene*0.24,rim) + light;
  return vec4f(mix(wet,scene,smoothstep(0.94,1.,bead.z)),1.);
}
