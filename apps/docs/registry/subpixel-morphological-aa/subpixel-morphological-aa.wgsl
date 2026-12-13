// Jimenez et al., 2012, eq. 1 with the authors’ shared six-delta maximum.
// RG = north and west. Both compare against the same neighbourhood.
fn subpixelMorphologicalLuma(src: texture_2d<f32>, p: vec2i) -> f32 {
  let q = clamp(p, vec2i(0), vec2i(textureDimensions(src)) - 1);
  return dot(textureLoad(src,q,0).rgb, vec3f(0.2126,0.7152,0.0722));
}
export fn subpixelMorphologicalEdges(src: texture_2d<f32>, p: vec2i) -> vec2f {
  let m = subpixelMorphologicalLuma(src,p);
  let dx = vec2i(1,0);
  let dy = vec2i(0,1);
  let near = vec2f(subpixelMorphologicalLuma(src,p-dy),subpixelMorphologicalLuma(src,p-dx));
  let far = vec2f(subpixelMorphologicalLuma(src,p-2*dy),subpixelMorphologicalLuma(src,p-2*dx));
  let back = vec2f(subpixelMorphologicalLuma(src,p+dy),subpixelMorphologicalLuma(src,p+dx));
  let delta = abs(near-m);
  let peak = max(delta,abs(back-m));
  let allDeltas = max(peak,abs(near-far));
  let limit = vec2f(max(0.2,max(allDeltas.x,allDeltas.y)));
  return select(vec2f(0),vec2f(1),2.0*delta >= limit);
}

// Return the parallel and crossing bits in the coordinate system of this span.
fn subpixelMorphologicalBits(edges: texture_2d<f32>, p: vec2i, axis: i32) -> vec2i {
  if (any(p < vec2i(0)) || any(p >= vec2i(textureDimensions(edges)))) { return vec2i(0); }
  let bits = vec2i(textureLoad(edges,p,0).rg);
  return select(bits,bits.yx,axis == 1);
}
fn subpixelMorphologicalCross(edges: texture_2d<f32>, p: vec2i, axis: i32, n: vec2i) -> i32 {
  return 3 * subpixelMorphologicalBits(edges,p,axis).y + subpixelMorphologicalBits(edges,p-n,axis).y;
}

// Two candidate edges per lookup. The primary two bits of the 1/4,1/8
// bilinear footprint weigh 21/32 and 7/32. Rows are flipped and cropped.
fn subpixelMorphologicalEnd(edges: texture_2d<f32>, search: texture_2d<f32>, p: vec2i, axis: i32, t: vec2i, n: vec2i, sign: i32) -> vec4f {
  let step = t * sign;
  var q = p + select(vec2i(0),t,sign > 0);
  var d = 0;
  for (var i = 0; i < 8; i++) {
    if (subpixelMorphologicalCross(edges,q,axis,n) != 0) { break; }
    let a = subpixelMorphologicalBits(edges,p + (d+1)*step,axis).x;
    if (a == 0) { break; }
    let b = subpixelMorphologicalBits(edges,p + (d+2)*step,axis).x;
    let crossed = subpixelMorphologicalCross(edges,q+step,axis,n) != 0;
    let col = select(select(0,21,crossed),select(33,40,crossed),sign > 0);
    let row = 31 - 21*a - 7*b;
    let advance = i32(round(textureLoad(search,vec2i(col,row),0).r * (255.0/127.0)));
    q += advance*step;
    d += advance;
    if (advance < 2) { break; }
  }
  let tile = 16.0*f32(subpixelMorphologicalCross(edges,q,axis,n)) + sqrt(f32(d));
  return vec4f(f32(d),tile,f32(subpixelMorphologicalBits(edges,q+n,axis).y),f32(subpixelMorphologicalBits(edges,q-2*n,axis).y));
}

fn subpixelMorphologicalDiagonal(edges: texture_2d<f32>, p: vec2i, axis: i32, t: vec2i, n: vec2i, slope: i32, sign: i32) -> vec2i {
  let step = sign * (t + slope*n);
  let joint = select(vec2i(0),t,slope > 0);
  var q = p;
  var d = 0;
  for (var i = 0; i < 8; i++) {
    if (subpixelMorphologicalBits(edges,q+step,axis).x == 0 || subpixelMorphologicalBits(edges,q+step+joint,axis).y == 0) { break; }
    q += step;
    d++;
  }
  let end = q + select(vec2i(0),t,sign > 0) + sign*slope*n;
  let code = subpixelMorphologicalBits(edges,end,axis).y + 2*subpixelMorphologicalBits(edges,q+sign*t,axis).x;
  return vec2i(d,20*code+d);
}

fn subpixelMorphologicalPair(edges: texture_2d<f32>, area: texture_2d<f32>, search: texture_2d<f32>, p: vec2i, axis: i32) -> vec2f {
  if (subpixelMorphologicalBits(edges,p,axis).x == 0) { return vec2f(0); }
  let t = vec2i(1-axis,axis);
  let n = t.yx;
  for (var slope = -1; slope <= 1; slope += 2) {
    if (subpixelMorphologicalBits(edges,p+select(vec2i(0),t,slope>0),axis).y == 0) { continue; }
    let a = subpixelMorphologicalDiagonal(edges,p,axis,t,n,slope,-1);
    let b = subpixelMorphologicalDiagonal(edges,p,axis,t,n,slope,1);
    if (a.x + b.x >= 2) {
      let diag = textureLoad(area,vec2i(80+a.y,b.y),0).rg;
      return select(diag.yx,diag,slope > 0);
    }
  }
  let a = subpixelMorphologicalEnd(edges,search,p,axis,t,n,-1);
  let b = subpixelMorphologicalEnd(edges,search,p,axis,t,n,1);
  let uv = vec2f(a.y,b.y);
  let q = vec2i(uv);
  let f = fract(uv);
  let top = mix(textureLoad(area,q,0).rg,textureLoad(area,q+vec2i(1,0),0).rg,f.x);
  let bottom = mix(textureLoad(area,q+vec2i(0,1),0).rg,textureLoad(area,q+vec2i(1),0).rg,f.x);
  // At the midpoint both ends contribute half their usual attenuation.
  let nearest = select(b.zw,a.zw,a.x < b.x);
  let corners = select(nearest,0.5*(a.zw+b.zw),a.x == b.x);
  return mix(top,bottom,f.y) * (1.0 - 0.75 * corners);
}

export fn subpixelMorphologicalWeights(edges: texture_2d<f32>, area: texture_2d<f32>, search: texture_2d<f32>, p: vec2i) -> vec4f {
  return vec4f(subpixelMorphologicalPair(edges,area,search,p,0),subpixelMorphologicalPair(edges,area,search,p,1));
}

export fn subpixelMorphologicalBlend(src: texture_2d<f32>, weights: texture_2d<f32>, p: vec2i) -> vec4f {
  let m = textureLoad(src,p,0);
  let w = textureLoad(weights,p,0);
  let last = vec2i(textureDimensions(src))-1;
  let dx = vec2i(1,0);
  let dy = vec2i(0,1);
  let s = select(0.0,textureLoad(weights,min(last,p+dy),0).g,p.y < last.y);
  let e = select(0.0,textureLoad(weights,min(last,p+dx),0).a,p.x < last.x);
  let vertical = max(w.r,s) >= max(w.b,e);
  let ab = select(vec2f(w.b,e),vec2f(w.r,s),vertical);
  if (ab.x+ab.y == 0.0) { return m; }
  let axis = select(dx,dy,vertical);
  let left = textureLoad(src,max(p-axis,vec2i(0)),0).rgb;
  let right = textureLoad(src,min(p+axis,last),0).rgb;
  let colour = mix(mix(m.rgb,left,ab.x),mix(m.rgb,right,ab.y),ab.y/(ab.x+ab.y));
  return vec4f(colour,m.a);
}
