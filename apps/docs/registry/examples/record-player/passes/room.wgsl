import { perlinFbm3 } from "../../../improved-perlin-noise/improved-perlin-noise.wgsl";
import { misSkyDirection } from "../../../mis-path-tracer/environment.wgsl";

// The surroundings: a low sun and evening sky to the one side, a dim plastered room to
// the other. The window that frames them is real geometry in model.ts.
struct Room { sun: vec3f, size: f32, light: vec3f, sky: f32 }
@group(0) @binding(0) var map: texture_storage_2d<rgba16float,write>;
@group(0) @binding(1) var<uniform> room: Room;

fn glow(d: vec3f, at: vec3f, width: f32, height: f32) -> f32 {
  let side = normalize(cross(vec3f(0.,1.,0.),at));
  let up = cross(at,side);
  let p = vec2f(dot(d,side),dot(d,up))/max(dot(d,at),1e-3);
  let q = abs(p)-vec2f(width,height);
  return step(0.,dot(d,at))*(1.-smoothstep(-.03,.03,max(q.x,q.y)));
}

@compute @workgroup_size(8,8) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(map);
  if (any(id.xy >= size)) { return; }
  let texel = 1./f32(size.y);
  var sum = vec3f(0.);
  for (var k = 0u; k < 16u; k++) {
    let d = misSkyDirection((vec2f(id.xy)+(vec2f(f32(k & 3u),f32(k >> 2u))+.5)/4.)/vec2f(size),0.);
    let flat = normalize(vec3f(room.sun.x,0.,room.sun.z));
    let outside = smoothstep(-.05,.25,dot(d,flat));
    let height = saturate(d.y);
    let near = pow(saturate(dot(d,room.sun)),6.);
    var c = mix(vec3f(1.05,.62,.34),vec3f(.24,.42,.80),smoothstep(0.,.55,height));
    c = (c+vec3f(1.5,.72,.28)*near)*room.sky;
    let wall = mix(vec3f(.075,.066,.062),vec3f(.25,.25,.27),smoothstep(-.4,.9,d.y));
    // Two tall windows further down the room, for metal and lacquer to reflect.
    let side = normalize(vec3f(-flat.z,0.,flat.x));
    let far = glow(d,normalize(side*1.0+vec3f(0.,.55,0.)-flat*.35),.16,.42)+glow(d,normalize(side*.62+vec3f(0.,.52,0.)-flat*.78),.13,.40);
    c = mix(wall+far*vec3f(1.5,1.7,2.1),c,outside);
    let angle = acos(clamp(dot(d,room.sun),-1.,1.));
    c += room.light*(1.-smoothstep(room.size*.80,room.size,angle));
    sum += c/16.;
  }
  textureStore(map,id.xy,vec4f(sum,1.));
}
