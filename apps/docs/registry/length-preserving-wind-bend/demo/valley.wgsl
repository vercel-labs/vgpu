import { decodeRadiance } from "./radiance.wgsl";
import { grain } from "./noise.wgsl";
import { sunlight, viewRay, orbitTurn } from "./wind.wgsl";
@group(0) @binding(0) var scene: texture_2d<f32>;
@group(0) @binding(1) var linearClamp: sampler;
@group(0) @binding(2) var<uniform> orbit: vec4f;

@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(scene));
  let uv = p.xy/size;
  let ndc = uv*2.0-1.0;
  let ray = orbitTurn(viewRay(ndc,size.x/size.y), orbit);
  let radius = distance(ray,sunlight);
  var surface = textureSampleLevel(scene, linearClamp, uv, 0);
  // A narrow plane of focus across the near flowers, with a softer foreground.
  let blur = 0.0018*(1.0-smoothstep(1.82,3.24,surface.a*24.0));
  if(blur>0.0 && surface.a>0.0){
    for(var i=0;i<10;i++){
      let a = f32(i)*2.4;
      let o = vec2f(cos(a),sin(a))*sqrt(f32(i)+1.0)*blur*size.y/size;
      surface += textureSampleLevel(scene,linearClamp,uv+o,0);
    }
    surface /= 11.0;
  }
  var c = decodeRadiance(surface.rgb);

  c += vec3f(1.0,0.48,0.135)*0.015/(0.029+radius*radius);
  c *= 1.0-0.19*dot(ndc,ndc);
  let film = c*(2.51*c+0.03)/(c*(2.43*c+0.59)+0.14);
  return vec4f(pow(saturate(film),vec3f(0.4545))+(grain(p.xy)-0.5)/255.0,1);
}
