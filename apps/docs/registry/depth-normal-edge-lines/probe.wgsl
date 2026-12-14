struct Test { mode: u32 }
@group(0) @binding(0) var<uniform> test: Test;
@fragment fn fs_main(@builtin(position) p:vec4f)->@location(0) vec4f {
  let side = p.x > 16.;
  let n = vec3f(0,0,1);
  switch test.mode {
    case 0u: {return vec4f(n,select(4.,5.,side));}
    case 1u: {return vec4f(select(n,vec3f(1,0,0),side),4.);}
    case 2u: {return vec4f(n,1./(.2+p.x*.08));}
    case 3u: {return vec4f(n,select(16.,17.,side));}
    case 5u: {return vec4f(select(n,vec3f(1,0,0),side),select(4.,5.,side));}
    default: {return vec4f(1,.5,.25,1);}
  }
}
