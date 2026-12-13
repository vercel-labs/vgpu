// Loop & Blinn, sections 3–5. K,L,M are affine; differentiate those instead of
// differencing the high-order polynomial over a whole pixel near a singularity.
export fn loopBlinnCoverage(klm: vec3f, mode: f32) -> f32 {
  let k = klm.x;
  let l = klm.y;
  let m = klm.z;
  let cubic = abs(mode) == 3.0;
  let f = select(k*k - l, k*k*k - l*m, cubic);
  let g = select(vec3f(2.*k,-1,0), vec3f(3.*k*k,-m,-l), cubic);
  let width = length(vec2f(dot(g,dpdx(klm)), dot(g,dpdy(klm))));
  if (mode == 0.) { return 1.; }
  if (width == 0.) { return select(0.,1.,mode*f <= 0.); }
  return saturate(.5-sign(mode)*f/width);
}
