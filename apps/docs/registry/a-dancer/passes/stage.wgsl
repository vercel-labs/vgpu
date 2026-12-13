import { Stage, stageOrigin, stageScale } from "../a-dancer.wgsl";
@group(0) @binding(0) var<uniform> stage:Stage;
@group(0) @binding(1) var figure:texture_2d<f32>;
@group(0) @binding(2) var shadowMap:texture_2d<f32>;
@fragment fn fs_main(@builtin(position) pixel:vec4f)->@location(0) vec4f {
  let uv = pixel.xy/stage.size;
  let p = (uv-stageOrigin(stage.size))*stage.size/stageScale(stage.size);
  let r = length(p+vec2f(0,1.21));
  let amber = vec3f(1.,.44,.19);
  let dusk = vec3f(.026,.003,.008);
  let light = exp(-r*r*.63);
  var bg = dusk + vec3f(.62,.065,.023)*light;
  bg += amber*(1.-smoothstep(.995,1.,r))*(.48-.23*p.y);
  if (p.y>-.24) {
    let floor = exp(-p.x*p.x*.55-6.*abs(p.y));
    var occlusion = 0.;
    for(var i=-2;i<=2;i++){for(var j=-2;j<=2;j++){
      occlusion += textureLoad(shadowMap,vec2i(pixel.xy)+vec2i(i,j),0).r*.04;
    }}
    bg=(dusk+floor*vec3f(.57,.115,.032))*(1.-.83*occlusion);
  }
  let grain = fract(52.982*fract(dot(floor(pixel.xy),vec2f(.06711,.00583))))-.5;
  let body = textureLoad(figure,vec2i(pixel.xy),0);
  let linear = bg*(1.+grain*.09)*(1.-body.a)+body.rgb;
  return vec4f(pow(max(linear,vec3f(0)),vec3f(1./2.2)),1.);
}
