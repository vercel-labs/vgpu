import { simplexNoise3 } from "../../simplex-noise/simplex-noise.wgsl";

export fn orbitTerrain(p: vec3f) -> f32 {
  var f=0.;
  var gain=1.;
  var q=p;
  for(var i=0;i<8;i++){
    f+=gain*simplexNoise3(q,21u);
    gain*=.55;
    q=q*2.07+vec3f(1.7,3.1,7.9);
  }
  return f;
}
export fn orbitCloudDeck(p: vec3f) -> f32 {
  var q=p/420.;
  q.z+=.27*simplexNoise3(q*.72,9u);
  q.x+=.31*simplexNoise3(q*.63,15u);
  q.z*=1.6;
  var coverage=.42*simplexNoise3(q*.4,8u);
  var gain=.62;
  for(var j=0;j<8;j++){
    coverage+=gain*simplexNoise3(q,4u);
    gain*=.69;
    q=q*2.03+vec3f(1.2,3.1,5.7);
  }
  return smoothstep(.015,.59,coverage)*(.84+.16*simplexNoise3(p/8.,6u));
}
