// Centre-relative kilometres. Each atlas tile holds sun cosine × view cosine;
// interpolate height and relative azimuth explicitly, never across a tile seam.
export struct Bruneton { ray: vec4f, ozone: vec4f, medium: vec4f, phase: vec4f }
export struct BrunetonLight { radiance: vec3f, transmittance: vec3f }
export struct BrunetonSurface { sun: vec3f, sky: vec3f }
export struct BrunetonRay { p: vec3f, v: vec3f, sun: vec3f, distance: f32 }

export fn brunetonHorizon(a: Bruneton, r: f32) -> f32 {
  return -sqrt(max(0.,(r-a.ray.w)*(r+a.ray.w)))/r;
}
export fn brunetonHeight(a: Bruneton, r: f32) -> f32 {
  return sqrt(saturate((r-a.ray.w)/a.ozone.w));
}
export fn brunetonSunCoord(mu: f32) -> f32 { return .5+.5*sign(mu)*sqrt(abs(clamp(mu,-1.,1.))); }
export fn brunetonSunCos(x: f32) -> f32 { let t=2.*x-1.; return t*abs(t); }
export fn brunetonCircle(mu: f32) -> f32 { return sqrt(max(0.,1.-mu*mu)); }
export fn brunetonDecode(a: Bruneton, uv: vec2f) -> BrunetonRay {
  let pixel=floor(uv*vec2f(256.,1920.));
  let h=floor(pixel.y/80.)/23.;
  let r=a.ray.w+h*h*a.ozone.w;
  let horizon=brunetonHorizon(a,r);
  let row=pixel.y%80.;
  let ground=row<40.;
  let f=select(row-40.,39.-row,ground)/39.;
  let mu=mix(horizon,select(1.,-1.,ground),f*f);
  let ms=brunetonSunCos((pixel.x%32.)/31.);
  let phi=floor(pixel.x/32.)*3.14159265/7.;
  let sun=vec3f(cos(phi)*brunetonCircle(ms),ms,sin(phi)*brunetonCircle(ms));
  let bound=select(a.ray.w+a.ozone.w,a.ray.w,ground);
  let d=sqrt(max(0.,r*r*mu*mu+(bound-r)*(bound+r)));
  return BrunetonRay(vec3f(0.,r,0.),vec3f(brunetonCircle(mu),mu,0.),sun,max(0.,select(d,-d,ground)-r*mu));
}
export fn brunetonAtlas(a: Bruneton, p: vec3f, v: vec3f, sun: vec3f) -> vec4f {
  let r=length(p);
  let n=p/r;
  let mu=dot(n,v);
  let ms=dot(n,sun);
  let horizon=brunetonHorizon(a,r);
  let ground=mu<horizon;
  let f=sqrt(saturate(abs(mu-horizon)/select(1.-horizon,1.+horizon,ground)));
  let row=select(40.+39.*f,39.-39.*f,ground);
  let cosPhi=dot(v-n*mu,sun-n*ms)/max(.00001,brunetonCircle(mu)*brunetonCircle(ms));
  return vec4f(.5+31.*brunetonSunCoord(ms),.5+row,7.*acos(clamp(cosPhi,-1.,1.))/3.14159265,23.*brunetonHeight(a,r));
}
export fn brunetonLookup(t: texture_2d<f32>, s: sampler, q: vec4f) -> vec3f {
  let tile=vec2f(32.,80.);
  let size=vec2f(256.,1920.);
  let lo=(q.xy+floor(q.zw)*tile)/size;
  let hi=(q.xy+ceil(q.zw)*tile)/size;
  let f=fract(q.zw);
  return mix(mix(textureSampleLevel(t,s,lo,0.).rgb,textureSampleLevel(t,s,vec2f(hi.x,lo.y),0.).rgb,f.x),
    mix(textureSampleLevel(t,s,vec2f(lo.x,hi.y),0.).rgb,textureSampleLevel(t,s,hi,0.).rgb,f.x),f.y);
}
export fn brunetonPhase(c: f32, g: f32) -> vec2f {
  let d=max(.0001,1.+g*g-2.*g*c);
  return (3./(16.*3.14159265))*(1.+c*c)*vec2f(1.,2.*(1.-g*g)/((2.+g*g)*d*sqrt(d)));
}
export fn brunetonRadiance(a: Bruneton, molecular: texture_2d<f32>, aerosol: texture_2d<f32>, multiple: texture_2d<f32>, s: sampler, q: vec4f, c: f32) -> vec3f {
  let phase=brunetonPhase(c,a.phase.x);
  return phase.x*brunetonLookup(molecular,s,q)+phase.y*brunetonLookup(aerosol,s,q)+brunetonLookup(multiple,s,q);
}
export fn brunetonDensities(a: Bruneton, h: f32) -> vec2f { return exp(-max(0.,h)/a.medium.xy); }
export fn brunetonExtinction(a: Bruneton, h: f32) -> vec3f {
  let rho=brunetonDensities(a,h);
  return a.ray.xyz*rho.x+vec3f(a.medium.w*rho.y)+a.ozone.xyz*saturate(1.-abs(h-25.)/15.);
}
export fn brunetonTransmission(a: Bruneton, t: texture_2d<f32>, s: sampler, p: vec3f, v: vec3f) -> vec3f {
  let r=length(p);
  let horizon=brunetonHorizon(a,r);
  let u=sqrt(saturate((dot(p,v)/r-horizon)/(1.-horizon)));
  let uv=(vec2f(u,brunetonHeight(a,r))*vec2f(255.,63.)+.5)/vec2f(256.,64.);
  return textureSampleLevel(t,s,uv,0.).rgb;
}
export fn brunetonSolar(a: Bruneton, t: texture_2d<f32>, s: sampler, p: vec3f, sun: vec3f) -> vec3f {
  let r=length(p);
  return brunetonTransmission(a,t,s,p,sun)*smoothstep(-.004675,.004675,dot(p,sun)/r-brunetonHorizon(a,r));
}
export fn brunetonIrradiance(a: Bruneton, t: texture_2d<f32>, e: texture_2d<f32>, s: sampler, p: vec3f, normal: vec3f, sun: vec3f) -> BrunetonSurface {
  let n=normalize(p);
  let uv=(vec2f(brunetonSunCoord(dot(n,sun)),brunetonHeight(a,length(p)))*vec2f(63.,15.)+.5)/vec2f(64.,16.);
  let sky=textureSampleLevel(e,s,uv,0.).rgb*(.5+.5*dot(n,normal));
  return BrunetonSurface(brunetonSolar(a,t,s,p,sun)*max(0.,dot(normal,sun)),sky);
}
export fn brunetonEntry(a: Bruneton, eye: vec3f, v: vec3f) -> f32 {
  let top=a.ray.w+a.ozone.w;
  let r=length(eye);
  if(r<=top){return 0.;}
  let b=dot(eye,v);
  let d=b*b+(top-r)*(top+r);
  if(d<=0. || b>=0.){return -1.;}
  return -b-sqrt(d);
}
export fn brunetonSky(a: Bruneton, molecular: texture_2d<f32>, aerosol: texture_2d<f32>, multiple: texture_2d<f32>, t: texture_2d<f32>, s: sampler, eye: vec3f, view: vec3f, sun: vec3f) -> BrunetonLight {
  let entry=brunetonEntry(a,eye,view);
  if(entry<0.){return BrunetonLight(vec3f(0.),vec3f(1.));}
  let p=eye+view*entry;
  let q=brunetonAtlas(a,p,view,sun);
  let tr=select(brunetonTransmission(a,t,s,p,view),vec3f(0.),q.y<40.);
  return BrunetonLight(brunetonRadiance(a,molecular,aerosol,multiple,s,q,dot(view,sun)),tr);
}
export fn brunetonAerial(a: Bruneton, molecular: texture_2d<f32>, aerosol: texture_2d<f32>, multiple: texture_2d<f32>, t: texture_2d<f32>, s: sampler, eye: vec3f, end: vec3f, sun: vec3f) -> BrunetonLight {
  let distance=length(end-eye);
  let v=(end-eye)/max(distance,1e-7);
  let entry=brunetonEntry(a,eye,v);
  if(entry<0. || entry>=distance){return BrunetonLight(vec3f(0.),vec3f(1.));}
  if(length(end)>a.ray.w+a.ozone.w){return brunetonSky(a,molecular,aerosol,multiple,t,s,eye,v,sun);}
  let p=eye+entry*v;
  let q=brunetonAtlas(a,p,v,sun);
  let ground=q.y<40.;
  let dir=select(v,-v,ground);
  let near=brunetonTransmission(a,t,s,select(p,end,ground),dir);
  let far=brunetonTransmission(a,t,s,select(end,p,ground),dir);
  let tr=saturate(near/max(far,vec3f(1e-7)));
  let c=dot(v,sun);
  let l0=brunetonRadiance(a,molecular,aerosol,multiple,s,q,c);
  let l1=brunetonRadiance(a,molecular,aerosol,multiple,s,brunetonAtlas(a,end,v,sun),c);
  return BrunetonLight(max(vec3f(0.),l0-tr*l1),tr);
}
