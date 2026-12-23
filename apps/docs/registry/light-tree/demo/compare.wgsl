import { LightTreeNode, LIGHT_TREE_LEAF, lightTreeStart, lightTreeStep } from "../light-tree.wgsl";
import { pcgHash3d } from "../../pcg-hash/pcg-hash.wgsl";
struct Light { at: vec3f, size: f32, colour: vec3f, power: f32 }
struct View { size: vec2f, count: u32, frame: u32 }
@group(0) @binding(0) var<storage,read> nodes: array<LightTreeNode>;
@group(0) @binding(1) var<storage,read> lights: array<Light>;
@group(0) @binding(2) var<uniform> view: View;

fn second(n: LightTreeNode) -> u32 { return select(n.link,0u,(n.link & LIGHT_TREE_LEAF) != 0u); }
fn random(seed: vec3u) -> vec3f { return vec3f(pcgHash3d(seed) >> vec3u(8u))/16777216.; }

// Light from one lamp on a matte floor, as if it were a point.
fn light(i: u32, p: vec3f) -> vec3f {
  let l = lights[i];
  let to = l.at-p;
  let d = dot(to,to);
  return l.colour*max(to.y,0.)*inverseSqrt(d)/max(d,l.size*l.size);
}

// The same floor, the same lamps, the same sixteen samples per pixel. On the left each
// sample takes any lamp; on the right it walks the tree.
@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let uv = (position.xy-.5*view.size)/view.size.y;
  let eye = vec3f(0.,3.1,6.6);
  let f = normalize(vec3f(0.,-.10,0.)-eye);
  let r = normalize(cross(f,vec3f(0.,1.,0.)));
  let ray = normalize(f*1.55+uv.x*r-uv.y*cross(r,f));
  var colour = vec3f(.004,.005,.010);
  var far = 1e9;
  if (ray.y < 0.) {
    far = -eye.y/ray.y;
    let p = eye+ray*far;
    var sum = vec3f(0.);
    for (var k = 0u; k < 16u; k++) {
      let u = random(vec3u(vec2u(position.xy),view.frame*16u+k));
      if (position.x < .5*view.size.x) {
        sum += light(min(u32(u.x*f32(view.count)),view.count-1u),p)*f32(view.count);
      } else {
        var w = lightTreeStart(u.x);
        while (!w.done) {
          let n = nodes[w.index];
          w = lightTreeStep(w,n,nodes[w.index+1u],nodes[second(n)],p,vec3f(0.,1.,0.));
        }
        if (w.chance > 0.) { sum += light(w.light,p)/w.chance; }
      }
    }
    let grid = smoothstep(.012,.02,min(abs(fract(p.x)-.5),abs(fract(p.z)-.5)));
    colour += sum/16.*vec3f(.0030)*mix(.55,1.,grid)*exp(-.012*far*far);
  }
  for (var i = 0u; i < view.count; i++) {
    let l = lights[i];
    let to = l.at-eye;
    let along = dot(to,ray);
    let miss = length(to-ray*along);
    if (along > 0. && along < far+.1) {
      colour += l.colour*(.16*smoothstep(l.size,l.size*.4,miss)+.0011*exp(-miss*22.));
    }
  }
  colour = 1.-exp(-colour*1.5);
  let line = smoothstep(1.,2.,abs(position.x-.5*view.size.x));
  return vec4f(mix(vec3f(.75),pow(colour,vec3f(1./2.2)),line),1.);
}
