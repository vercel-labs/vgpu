// Strings of festival lights; distance in metres in alpha.
struct View { size: vec2f, depthOnly: f32 }
@group(0) @binding(0) var<uniform> view: View;
fn hash(a: f32) -> f32 { return fract(sin(a * 78.233) * 4375.5453); }
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let uv = (pixel.xy - view.size * 0.5) / view.size.y;
  var z = 40.0;
  var rgb = vec3f(0.005,0.013,0.045) + vec3f(0.04,0.1,0.15) * exp(-5.0*length(uv - vec2f(-0.3,0.15)));
  for (var i = 0; i < 15; i++) {
    let row = f32(i);
    let spacing = 0.055 + row * 0.002;
    let cell = round(uv.x / spacing + row * 0.37);
    let seed = row * 63.0 + cell;
    let center = vec2f((cell - row * 0.37)*spacing, 0.048*row - 0.26 + 0.14*sin(row*1.7 + uv.x*2.) + 0.043*hash(seed));
    let dist = length(uv - center);
    let tint = mix(vec3f(0.04,0.6,1.), vec3f(1.,0.23,0.035), step(0.36,hash(seed+5.)));
    let light = tint * pow(hash(seed+1.), 3.);
    rgb += light * (0.3*exp(-55.*dist)*(1.-smoothstep(0.014,0.027,dist)) + 35.*(1.0-smoothstep(0.003,0.006,dist)));
  }
  for (var i = 0; i < 3; i++) {
    let j = f32(i);
    let pitch = 0.10 + 0.065*j;
    let nearest = round((uv.x + j*0.06)/pitch)*pitch - j*0.06;
    let slope = 0.45 - 0.42*j;
    let height = -0.31 + j*0.25;
    let cord = height + slope*uv.x - 0.35*uv.x*uv.x;
    let size = 0.010 + 0.009*j;
    let distance = array<f32,3>(3., 0.85, 0.48)[i];
    if (abs(uv.y-cord)<size*0.085) {
      rgb = vec3f(0.006,0.009,0.015);
      z = distance;
    }
    let local = uv - vec2f(nearest, height + slope*nearest - 0.35*nearest*nearest);
    let q = local / size;
    if (abs(q.x)<0.39 && q.y>0. && q.y<1.) {
      rgb = vec3f(0.006,0.009,0.015) + vec3f(0.1,0.042,0.008)*smoothstep(0.22,0.4,q.x);
      z = distance;
    }
    let d = length(q-vec2f(0.,1.65));
    let gold = vec3f(1.,0.33,0.055);
    // A halo outlives its nearest-bulb cell. Include both neighbours and
    // taper to zero before either can leave this three-bulb window.
    for (var k = -1; k <= 1; k++) {
      let x = nearest + f32(k)*pitch;
      let bulb = vec2f(x, height + slope*x - 0.35*x*x + 1.65*size);
      let r = length(uv - bulb);
      let glow = 0.65*exp(-1.2*r/size) + 0.08*exp(-0.35*r/size);
      rgb += gold * glow * (1.0-smoothstep(pitch,1.49*pitch,r));
    }
    if (d<0.91) {
      rgb = gold * (0.5 + 1.8*pow(d,6.) + 14.*exp(-4.*d*d));
      z = distance;
    }
  }
  // A close pendant crosses the focused wire. Its blurred silhouette
  // shows near coverage, not just distant highlights.
  let cable = uv.x + 0.593 - 0.038*uv.y;
  let bulb = vec2f(cable,uv.y-0.19);
  let r = length(bulb);
  if ((abs(cable)<0.008 && bulb.y < -0.075) || (abs(cable)<0.04 && abs(bulb.y+0.098)<0.043)) {
    rgb = vec3f(0.002,0.004,0.009) + 0.016*smoothstep(0.02,0.04,cable);
    z = 0.32;
  }
  if (r < 0.077) {
    let edge = smoothstep(0.047,0.077,r);
    let filament = exp(-80.*abs(bulb.y - 0.012*cos(72.*bulb.x)));
    rgb = vec3f(0.02,0.56,0.86)*(0.38 + edge + 6.*filament);
    z = 0.32;
  }
  return select(vec4f(rgb,1.),vec4f(z),view.depthOnly > 0.5);
}
