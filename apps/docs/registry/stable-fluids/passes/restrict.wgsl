// Full weighting: average the defect with the tensor product [1,2,1]/4.
// The coarse Laplacian is in coarse cell units, so multiply by the spacing ratio squared.
@group(0) @binding(0) var<storage,read> fine: array<vec2f>;
@group(0) @binding(1) var<storage,read_write> coarse: array<vec2f>;
fn cell(q: vec2i, n: i32) -> vec2f {
  let c = (q+n)%n;
  return fine[c.y*n+c.x];
}
@compute @workgroup_size(8,8)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let n = i32(round(sqrt(f32(arrayLength(&fine)))));
  let m = i32(round(sqrt(f32(arrayLength(&coarse)))));
  if (any(vec2i(id.xy)>=vec2i(m))) { return; }
  let h = f32(n)/f32(m);
  let centre = vec2f(id.xy)*h;
  let base = vec2i(floor(centre));
  var residual = 0.;
  // Odd widths put the sample between fine nodes. Interpolate the stencil there.
  let end = select(1,2,n!=2*m);
  for (var j = -1; j<=end; j++) {
    for (var i = -1; i<=end; i++) {
      let q = base+vec2i(i,j);
      let weight = max(vec2f(0),vec2f(2)-abs(vec2f(q)-centre));
      let f = cell(q,n);
      let sum = cell(q+vec2i(1,0),n).x + cell(q-vec2i(1,0),n).x
        + cell(q+vec2i(0,1),n).x + cell(q-vec2i(0,1),n).x;
      residual += weight.x*weight.y*(f.y-(sum-4.*f.x));
    }
  }
  coarse[i32(id.y)*m+i32(id.x)] = vec2f(0.,residual*h*h/16.);
}
