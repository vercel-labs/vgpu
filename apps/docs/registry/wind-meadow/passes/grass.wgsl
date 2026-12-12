import { MeadowView, meadowGlow } from "../wind-meadow.wgsl";
import { bezierBladePoint, bezierBladeTangent, bezierBladeShadingNormal, bezierBladeTaper, bezierBladeRootOcclusion } from "../../bezier-blade-grass/bezier-blade-grass.wgsl";
import { thicknessTranslucency, ThicknessTranslucencyParams } from "../../thickness-translucency/thickness-translucency.wgsl";
import { linearSrgbFromOklab } from "../../oklab-color/oklab-color.wgsl";
@group(0) @binding(0) var<uniform> view: MeadowView;
@group(0) @binding(1) var<storage,read> blades: array<vec4f>;
@group(0) @binding(2) var<storage,read> visible: array<u32>;
struct Vertex { @builtin(position) clip: vec4f, @location(0) radiance: vec3f, @location(1) uv: vec2f }
@vertex fn vs_main(@builtin(vertex_index) vertex: u32,@builtin(instance_index) instance: u32) -> Vertex {
  let far = vertex >= 12u;
  let t = f32((vertex % 12u) / 2u) / select(5.0,2.0,far);
  let side = select(-1.0,1.0,(vertex & 1u)==1u);
  let id = visible[instance + select(0u,arrayLength(&visible)/2u,far)];
  let root = blades[id];
  let tip = blades[id+1u];
  let shape = blades[id+2u];
  let m = vec3f(0,shape.x,0);
  let width = vec3f(tip.w,0,shape.y);
  let p = root.xyz + bezierBladePoint(m,tip.xyz,t) + side * shape.w * 0.52 * width * bezierBladeTaper(t);
  let normal = bezierBladeShadingNormal(bezierBladeTangent(m,tip.xyz,t),width);
  let eye = normalize(view.eye-p);
  let xz = root.xz;
  let cluster = 0.5 + 0.24*sin(xz.x*1.6+sin(xz.y*2.1)) + 0.23*sin(dot(xz,vec2f(0.9,1.3)));
  let ripe = smoothstep(0.52,1.0,0.65*shape.z+0.35*cluster);
  let lab = mix(vec3f(0.46,-0.082,0.091), vec3f(0.79,0.016,0.14), ripe);
  let tint = max(vec3f(0.0),linearSrgbFromOklab(lab));
  let through = thicknessTranslucency(normal,view.sun,eye,0.17+0.83*t,ThicknessTranslucencyParams(0.14,8,2.8,0.12));
  let diffuse = 0.29 + 0.5*abs(dot(normal,view.sun));
  let lit = (diffuse + through * vec3f(1.85,1.02,0.36)) * tint;
  let occlusion = bezierBladeRootOcclusion(t);
  let highlight = pow(t,5.0)*ripe*(0.26+through)*vec3f(1.0,0.61,0.17);
  let color = (lit + highlight) * occlusion * occlusion * (0.5+0.63*cluster);
  let haze = 1.0-exp(-0.032 * length(view.eye-p));
  let fog = vec3f(0.23,0.165,0.095) + meadowGlow(-eye, view.sun) * 0.5;
  return Vertex(view.vp*vec4f(p,1),mix(color,fog,haze),vec2f(side,t));
}
@fragment fn fs_main(v: Vertex) -> @location(0) vec4f {
  let edge = smoothstep(0.68,1.0,abs(v.uv.x));
  let fold = 0.77+0.16*v.uv.x+0.38*edge;
  return vec4f(v.radiance*fold,1);
}
