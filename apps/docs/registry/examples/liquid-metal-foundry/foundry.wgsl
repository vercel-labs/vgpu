import { sdfOperatorsSmoothUnion } from "../../sdf-operators/sdf-operators.wgsl";

// In each radial slice two strands sit opposite each other. Rotating that pair
// by 3/2 turns per revolution swaps the ends: a single continuous trefoil.
export fn foundryCasting(p: vec3f, open: f32, braid: f32, melt: f32) -> f32 {
  let radius = length(p.xy);
  let section = vec2f(radius-open,p.z);
  let tube = mix(mix(1.01,0.48,open),0.268,braid)-0.39*melt;
  if (braid == 0.0 || radius < 0.0001) {
    return length(section)-tube;
  }
  let amplitude = 0.54*braid;
  let bound = length(section)-amplitude-tube-0.045*(1.0-braid);
  if (bound > 0.12) { return bound; }

  // Refine the closest point on each winding in parallel. The initial slice
  // passes through p; delta is the angular correction along the centreline.
  let angle = 1.5*atan2(p.y,p.x);
  let signPair = vec2f(1,-1)*amplitude;
  var delta = vec2f(0);
  for (var i=0; i<3; i++) {
    let a = angle+1.5*delta;
    let x = signPair*cos(a);
    let z = signPair*sin(a);
    let r = open+x;
    let u = radius*cos(delta);
    let v = radius*sin(delta);
    let gradient = r*v+1.5*((u-open)*z-p.z*x);
    let curvature = r*u-3.0*v*z+2.25*((u-open)*x+p.z*z);
    delta -= clamp(gradient/max(curvature,vec2f(0.32)),vec2f(-0.38),vec2f(0.38));
  }
  let a = angle+1.5*delta;
  let dx = open+signPair*cos(a)-radius*cos(delta);
  let dy = radius*sin(delta);
  let dz = signPair*sin(a)-p.z;
  let distance = sqrt(dx*dx+dy*dy+dz*dz);
  return sdfOperatorsSmoothUnion(distance.x,distance.y,0.18*(1.0-braid)*smoothstep(0.0,0.2,braid))-tube;
}
