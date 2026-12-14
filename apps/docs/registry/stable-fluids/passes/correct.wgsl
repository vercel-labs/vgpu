@group(0) @binding(0) var<storage,read> coarse: array<vec2f>;
@group(0) @binding(1) var<storage,read_write> fine: array<vec2f>;
@compute @workgroup_size(8,8)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let n = u32(round(sqrt(f32(arrayLength(&fine)))));
  let m = u32(round(sqrt(f32(arrayLength(&coarse)))));
  if (any(id.xy>=vec2u(n))) { return; }
  let pos = vec2f(id.xy)*(f32(m)/f32(n));
  let a = vec2u(pos);
  let b = (a+1u)%m;
  let t = fract(pos);
  let lower = mix(coarse[a.y*m+a.x].x,coarse[a.y*m+b.x].x,t.x);
  let upper = mix(coarse[b.y*m+a.x].x,coarse[b.y*m+b.x].x,t.x);
  fine[id.y*n+id.x].x += mix(lower,upper,t.y);
}
