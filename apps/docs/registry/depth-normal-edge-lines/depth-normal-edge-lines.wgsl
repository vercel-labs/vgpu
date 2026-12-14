export struct EdgeLinesParams {
  width:f32, depth:f32, crease:f32, creaseWidth:f32, taperZ:f32, ink:f32,
}
export fn edgeLinesGuide(n:vec3f,z:f32) -> vec4f { return vec4f(n,z); }
export fn edgeLinesDepth(z:vec3f, t:f32) -> f32 {
  // Reciprocal axial depth is affine on a perspective plane.
  return saturate((2.-z.y/z.x-z.y/z.z-t)/t);
}
export fn edgeLinesNormal(a:vec3f,b:vec3f,t:f32) -> f32 {
  return saturate((1.-dot(a,b)-t)/t);
}
export fn edgeLinesTint(rgb:vec3f,coverage:f32,ink:f32) -> vec3f {
  return rgb*(1.-ink*coverage);
}
// The nearer side owns a depth cut. Creases share a narrower stroke symmetrically.
export fn edgeLinesResponse(g:texture_2d<f32>,p:vec2i,opt:EdgeLinesParams) -> f32 {
  let hi = vec2i(textureDimensions(g))-1;
  let m = textureLoad(g,p,0);
  let w = opt.width*min(1.,opt.taperZ/m.w);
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
      let cut = select(0.,edgeLinesDepth(vec3f(a.w,m.w,b.w),opt.depth),full);
      let same = select(a,b,abs(b.w-m.w)<abs(a.w-m.w));
      let other = select(b,a,abs(b.w-m.w)<abs(a.w-m.w));
      let crease = max(edgeLinesNormal(m.xyz,same.xyz,opt.crease),edgeLinesNormal(m.xyz,other.xyz,opt.crease));
      let creaseAlpha = select(0.,crease,abs(other.w-m.w)<opt.depth*m.w);
      alpha = max(alpha,max(outer*cut,saturate(w*opt.creaseWidth+1.-f32(i))*creaseAlpha));
    }
  }
  return alpha;
}

// Reconstruct after shading: averaging depth first would manufacture creases.
// Keep the scalar path for materials that need their own compositing rule.
export fn edgeLinesTent(offset:vec2i) -> f32 {
  return f32((2-abs(offset.x))*(2-abs(offset.y)))/16.;
}
export fn edgeLinesFiltered(g:texture_2d<f32>,p:vec2i,opt:EdgeLinesParams) -> f32 {
  let hi = vec2i(textureDimensions(g))-1;
  var sum = 0.;
  for (var y=-1; y<=1; y++) {
    for (var x=-1; x<=1; x++) {
      let q = clamp(p+vec2i(x,y),vec2i(0),hi);
      sum += edgeLinesTent(vec2i(x,y))*edgeLinesResponse(g,q,opt);
    }
  }
  return sum;
}

// For opaque layers, resolve the coloured stroke and surface together. This
// avoids a sharp colour step sliding underneath an already filtered stroke.
export fn edgeLinesResolve(g:texture_2d<f32>,colour:texture_2d<f32>,p:vec2i,opt:EdgeLinesParams) -> vec3f {
  let hi = vec2i(textureDimensions(g))-1;
  if (opt.width<=0. || opt.ink<=0.) {return textureLoad(colour,p,0).rgb;}
  var sum = vec3f(0);
  for (var y=-1; y<=1; y++) {
    for (var x=-1; x<=1; x++) {
      let q = clamp(p+vec2i(x,y),vec2i(0),hi);
      let weight = edgeLinesTent(vec2i(x,y));
      let c = textureLoad(colour,q,0).rgb;
      sum += weight*edgeLinesTint(c,edgeLinesResponse(g,q,opt),opt.ink);
    }
  }
  return sum;
}

// Preserve the short forms for existing shaders.
export fn edgeLinesCoverage(g:texture_2d<f32>,p:vec2i,width:f32) -> f32 {
  return edgeLinesFiltered(g,p,EdgeLinesParams(width,.04,.22,.25,8.,.88));
}
export fn edgeLinesCombine(rgb:vec3f,coverage:f32) -> vec3f {
  return edgeLinesTint(rgb,coverage,.88);
}
