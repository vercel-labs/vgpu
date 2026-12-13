// Area-weighted, so the final 1x1 also preserves the mean of an odd image.
@group(0) @binding(0) var source: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec2f {
  let side = textureDimensions(source).x;
  let scale = f32(side)/f32(side/2u);
  let a = floor(p.xy)*scale;
  let b = a+scale;
  let base = vec2i(floor(a));
  var sum = vec2f(0);
  for (var j=0;j<3;j++) {
    for (var i=0;i<3;i++) {
      let q = base+vec2i(i,j);
      let lo = vec2f(q);
      let coverage = max(vec2f(0),min(b,lo+1.0)-max(a,lo));
      if (all(coverage>vec2f(0))) {
        sum += coverage.x*coverage.y*textureLoad(source,min(q,vec2i(i32(side)-1)),0).rg;
      }
    }
  }
  return sum/(scale*scale);
}
