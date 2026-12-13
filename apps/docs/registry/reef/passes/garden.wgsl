import { ReefView, ReefVertex, reefClip, reefMist, reefPattern } from "../reef.wgsl";
@group(0) @binding(0) var<storage,read> view: ReefView;
@group(0) @binding(1) var<storage,read> mesh: array<ReefVertex>;
struct Sprig { @builtin(position) clip:vec4f, @location(0) world:vec4f, @location(1) normal:vec4f }
@vertex fn vs_main(@builtin(vertex_index) i:u32) -> Sprig {
  let v = mesh[i];
  return Sprig(reefClip(view,v.point.xyz),v.point,v.normal);
}
@fragment fn fs_main(in:Sprig) -> @location(0) vec4f {
  let h = in.world.w;
  let p = in.world.xyz;
  let polyp = 0.8+0.2*sin(p.x*52.)*sin(p.y*60.)*sin(p.z*63.);
  var colour = mix(vec3f(1.4,0.075,0.07),vec3f(1.75,0.6,0.085),h);
  if (h<0.) { colour=vec3f(0.048,0.079,0.068); }
  let n = normalize(in.normal.xyz);
  let diffuse = 0.17+max(0.,dot(n,normalize(vec3f(-0.5,1,0.36))));
  let shade = polyp*diffuse*view.light*reefPattern(p,view.time)*exp(-0.64*in.normal.w);
  return vec4f(reefMist(p,colour*shade,view),1);
}
