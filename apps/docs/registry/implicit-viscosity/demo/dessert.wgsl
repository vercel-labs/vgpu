export struct Camera { size: vec2f, scale: f32, syrup: f32, center: f32 }
export fn eye() -> vec3f { return vec3f(0,0.38461538,0.92307692); }
export fn up() -> vec3f { return vec3f(0,0.92307692,-0.38461538); }
export fn project(p: vec3f, camera: Camera) -> vec4f {
  let q = vec2f(p.x+sign(p.x)*(camera.center-8), dot(p,up())-5.55);
  return vec4f(2*camera.scale*q/camera.size,0.5-0.023*dot(p,eye()),1);
}
// Local coordinates about each saucer. The same mould defines solid contact and shading.
export fn custard(p: vec3f) -> f32 {
  let a = atan2(p.z,p.x+0.00001);
  let flute = 0.16*cos(12*a);
  let r = length(p.xz) + 0.22*p.y - 3.74 - flute;
  let q = vec2f(r,abs(p.y-2.18)-2.18)+0.34;
  return min(max(q.x,q.y),0.0)+length(max(q,vec2f(0)))-0.34;
}
export fn dish(r: f32) -> f32 { return 0.7*smoothstep(4.7,6.85,r); }
export fn index3(q: vec3i) -> i32 { return q.x+129*(q.y+65*q.z); }
