import { CoastCamera, coastGrid, coastProject, coastVertex, coastMist } from "../rocky-coast.wgsl";
import { octDecode } from "../../octahedral-encoding/octahedral-encoding.wgsl";
import { tilingSample } from "../../histogram-preserving-tiling/histogram-preserving-tiling.wgsl";
import { parallaxOcclusionStart, parallaxOcclusionStep, parallaxOcclusionOffset,
  parallaxSelfShadowStart, parallaxSelfShadowStep, parallaxSelfShadow } from "../../parallax-occlusion-mapping/parallax-occlusion-mapping.wgsl";
import { ggxSpecular } from "../../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
import { simplexNoise2 } from "../../simplex-noise/simplex-noise.wgsl";
@group(0) @binding(0) var<uniform> camera: CoastCamera;
@group(0) @binding(1) var land: texture_2d<f32>;
@group(0) @binding(2) var gaussian: texture_2d<f32>;
@group(0) @binding(3) var inverse: texture_2d<f32>;
@group(0) @binding(4) var repeated: sampler;

struct Rock { @builtin(position) clip: vec4f, @location(0) world: vec3f, @location(1) n: vec3f, @location(2) ao: f32 }
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Rock {
  let cell = coastVertex(i, 640u);
  let p = coastGrid(vec2f(cell) / vec2f(640,512));
  let data = textureLoad(land, cell, 0);
  let world = vec3f(p.x, data.x, p.y);
  return Rock(coastProject(camera, world), world, octDecode(data.yz), data.w);
}
fn relief(p: vec2f) -> f32 { return tilingSample(gaussian, inverse, repeated, p); }

@fragment fn fs_main(v: Rock) -> @location(0) vec4f {
  let p = v.world;
  let view = normalize(camera.eye - p);
  let dist = length(camera.eye - p);
  let l = normalize(vec3f(0.39,0.32,-0.86));
  let geo = normalize(cross(dpdy(p), dpdx(p)));
  var n = normalize(mix(v.n, geo, 0.38));
  // Choose the most nearly face-on of three fixed projections per triangle.
  let face = abs(geo);
  let side = max(face.x,face.z) > face.y;
  let axis = select(vec3f(1,0,0),vec3f(0,0,1),side && face.x > face.z);
  let crossAxis = select(vec3f(0,0,1),vec3f(0,1,0),side);
  let t = normalize(axis - n * dot(axis,n));
  let b = normalize(crossAxis - n * dot(crossAxis,n));
  let uv = vec2f(dot(p,axis),dot(p,crossAxis)) * 1.22;
  let near = 1.0 - smoothstep(8.0, 30.0, dist);
  var h = 0.5;
  var shade = 1.0;
  if (near > 0.0) {
    let basis = transpose(mat3x3f(t,b,n));
    var ray = parallaxOcclusionStart(basis * view, 0.024 * near, 6u, 16u);
    while (!ray.done) { ray = parallaxOcclusionStep(ray, relief(uv + ray.offset)); }
    let hit = uv + parallaxOcclusionOffset(ray);
    h = relief(hit);
    var shadow = parallaxSelfShadowStart(basis * l, ray.depth, 0.024 * near, 5u);
    while (!shadow.done) { shadow = parallaxSelfShadowStep(shadow, relief(hit + shadow.offset)); }
    shade = parallaxSelfShadow(shadow);
    let e = vec2f(1.0 / 128.0, 0);
    n = normalize(n + 1.48 * near * ((h - relief(hit + e)) * t + (h - relief(hit + e.yx)) * b));
  }
  let band = simplexNoise2(vec2f(p.x * 0.3 + p.z, 2.4 * p.y + 0.5 * p.x), 11u);
  let wet = 1.0 - smoothstep(1.3, 4.1, p.y + 0.46 * band);
  let albedo = mix(vec3f(0.078,0.076,0.071), vec3f(0.025,0.033,0.04), wet);
  let ambient = 0.28 + 0.58 * saturate(n.y) + 0.5 * shade * saturate(dot(n,l));
  let spec = ggxSpecular(n, view, l, mix(0.42, 0.17, wet), vec3f(0.04));
  let reflected = reflect(-view,n);
  let film = pow(1.0 - saturate(dot(view,n)), 4.0) * smoothstep(-0.15,0.65,reflected.y);
  let stone = albedo * (0.84 + 0.49 * band + 2.0 * (h - 0.5) * near) * ambient;
  let color = (0.17 + 0.83 * v.ao) * (stone + vec3f(0.24,0.34,0.42) * wet * film + spec * shade * 0.55);
  return vec4f(coastMist(color, dist), 1);
}
