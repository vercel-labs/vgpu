import { interiorMappingHit, interiorMappingLayer, interiorMappingSample } from "../interior-mapping.wgsl";
@group(0) @binding(0) var<uniform> view: vec4f;
// The page's (yaw, pitch, zoom): moves the viewpoint across the facade and scales the grid.
@group(0) @binding(1) var<uniform> orbit: vec3f;
fn shade(grid:vec2f,screen:vec2f)->vec3f {
  let uv = fract(grid);
  let slope = (screen-vec2f(cos(view.z*.6)*.38,.21)-0.6*vec2f(sin(orbit.x),sin(orbit.y)))*.78;
  let h = interiorMappingHit(uv,slope,0.78);
  let panel = interiorMappingLayer(uv,slope,h,0.37);
  let colors = array<vec3f,5>(vec3f(.92,.49,.27),vec3f(.25,.61,.70),vec3f(.18,.34,.50),vec3f(.96,.74,.48),vec3f(.27,.16,.29));
  var color = colors[h.face]*(.72+.28*h.uv.y);
  let tile=abs(fract(h.uv*6.0)-.5);
  color *= 1.0-.15*step(.48,max(tile.x,tile.y));
  let d=distance(panel.uv,vec2f(.5));
  if (panel.visible && abs(d-.24)<.032){color=vec3f(1.0,.92,.7);}
  if (any(abs(uv-0.5)>vec2f(.47))) {color=vec3f(.055,.064,.115);}
  return color;
}
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let screen = (p.xy-view.xy*0.5)*vec2f(1,-1)/view.y;
  let grid=screen*3.0*orbit.z+.5;
  let dx=dpdx(grid); let dy=dpdy(grid);
  var sum=vec3f(0);
  for(var i=0u;i<4u;i++){
    let cell=interiorMappingSample(grid,dx,dy,i);
    sum+=shade(cell,(cell-.5)/(3.0*orbit.z));
  }
  return vec4f(sum*.25,1);
}
