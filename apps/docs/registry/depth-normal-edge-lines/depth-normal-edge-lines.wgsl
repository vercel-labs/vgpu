export fn edgeLinesDepth(z:vec3f, t:f32) -> f32 {
  return saturate(((z.x+z.z-2.*z.y)/z.y-t)/t);
}
export fn edgeLinesNormal(a:vec3f,b:vec3f,t:f32) -> f32 {
  return saturate((1.-dot(a,b)-t)/t);
}
export fn edgeLinesCombine(rgb:vec3f,coverage:f32) -> vec3f {
  return rgb*(1.-.88*coverage);
}
// The nearer side owns a depth cut. Creases share a narrower stroke symmetrically.
export fn edgeLinesCoverage(g:texture_2d<f32>,p:vec2i,width:f32) -> f32 {
  let hi = vec2i(textureDimensions(g))-1;
  let m = textureLoad(g,p,0);
  let w = width*min(1.,8./m.w);
  var alpha = 0.;
  for(var i=1;i<=3;i++) {
    let outer = saturate(w+1.-f32(i));
    if (outer<=0.) {break;}
    for(var axis=0;axis<2;axis++) {
      let d = select(vec2i(i,0),vec2i(0,i),axis==1);
      let a = textureLoad(g,max(p-d,vec2i(0)),0);
      let b = textureLoad(g,min(p+d,hi),0);
      // A truncated stencil at the image border would turn a slope into a ridge.
      let full = all(p>=d) && all(p+d<=hi);
      let cut = select(0.,edgeLinesDepth(vec3f(a.w,m.w,b.w),.04),full);
      let near = select(a,b,abs(b.w-m.w)<abs(a.w-m.w));
      let far = select(b,a,abs(b.w-m.w)<abs(a.w-m.w));
      let crease = max(edgeLinesNormal(m.xyz,near.xyz,.22),edgeLinesNormal(m.xyz,far.xyz,.22));
      let creaseAlpha = select(0.,crease,abs(far.w-m.w)<.04*m.w);
      alpha = max(alpha,max(outer*cut,saturate(w*.25+1.-f32(i))*creaseAlpha));
    }
  }
  return alpha;
}
