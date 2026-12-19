import { sunlight, panes } from "./space.wgsl";
@group(0) @binding(0) var<storage,read> field:array<f32>;
@group(0) @binding(1) var<storage,read_write> flux:array<atomic<u32>>;
fn at(p:vec3i)->f32 {
  if(any(p<vec3i(0)) || any(p>=vec3i(129,37,101))){return 0.;}
  return field[p.x+129*(p.y+37*p.z)];
}
// Send an equal-area bundle from the window through the front surface.
// Its footprint on the wood contracts where neighbouring rays converge.
@compute @workgroup_size(8,8)
fn cs_main(@builtin(global_invocation_id) id:vec3u){
  let floorXZ=(vec2f(id.xy)+.5-vec2f(128,100))*.08;
  let floorPoint=vec3f(floorXZ.x,0,floorXZ.y);
  let light=sunlight();
  let energy=panes(floorPoint,light,.22);
  if(energy<=0.){return;}
  let axis=light/light.y;
  let x=vec3i(1,0,0);let y=vec3i(0,1,0);let z=vec3i(0,0,1);
  for(var j=60;j>0;j--){
    let p=floorPoint+axis*(.08*f32(j));
    let q=vec3i(round(p/.16))+vec3i(64,4,50);
    if(at(q)<1.68){continue;}
    let n=normalize(vec3f(at(q-x)-at(q+x),at(q-y)-at(q+y),at(q-z)-at(q+z))+1e-5);
    let ray=refract(-light,n,1./1.35);
    if(ray.y>=-.05||dot(n,light)<=0.){return;}
    let hit=p.xz-ray.xz*(p.y/ray.y);
    let center=vec2i(round(hit/.08+vec2f(128,100)));
    // Spread the bundle over the finite angular width of the light source.
    for(var v=-5;v<=5;v++){
      for(var u=-5;u<=5;u++){
        let cell=center+vec2i(u,v);
        if(any(cell<vec2i(0))||any(cell>=vec2i(256,200))){continue;}
        let power=energy*exp(-.095*f32(u*u+v*v));
        atomicAdd(&flux[cell.x+256*cell.y],u32(150.*power));
      }
    }
    return;
  }
}
