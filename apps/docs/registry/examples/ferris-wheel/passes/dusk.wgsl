import { perlinFbm3 } from "../../../improved-perlin-noise/improved-perlin-noise.wgsl";
import { misSkyDirection } from "../../../mis-path-tracer/environment.wgsl";
@group(0) @binding(0) var map: texture_storage_2d<rgba16float,write>;

// Half an hour after sunset: dark enough for the bulbs to own the scene, with just
// enough blue left to draw the outline of what they do not reach.
@compute @workgroup_size(8,8) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(map);
  if (any(id.xy >= size)) { return; }
  let d = misSkyDirection((vec2f(id.xy)+.5)/vec2f(size),0.);
  let h = max(d.y,0.);
  let west = pow(saturate(.5+.5*dot(normalize(vec2f(d.x,d.z)+1e-5),normalize(vec2f(-.55,-1.)))),3.);
  var c = mix(vec3f(.0105,.0215,.047),vec3f(.0017,.0036,.0115),smoothstep(0.,.55,h));
  c += west*vec3f(.150,.050,.018)*exp(-h*15.)+west*vec3f(.014,.010,.022)*exp(-h*4.);
  let cloud = perlinFbm3(vec3f(d.x/(h+.16)*1.3,d.z/(h+.16)*2.8,.4),29u,5u,2.05,.5);
  c *= 1.-.42*smoothstep(.02,.40,cloud)*smoothstep(0.,.10,h);
  c *= smoothstep(-.04,.005,d.y);
  textureStore(map,id.xy,vec4f(c,1.));
}
