// N includes both endpoints. Midpoints go to the brighter scalar level.
export fn steppedGradient(value: f32, levels: u32) -> f32 {
  let intervals = f32(max(levels,2u)-1u);
  return floor(saturate(value)*intervals+0.5)/intervals;
}
export fn steppedGradientRamp(low: vec3f, high: vec3f, value: f32, levels: u32) -> vec3f {
  return mix(low,high,steppedGradient(value,levels));
}
export fn steppedGradientBox(offset: vec2f, halfSize: vec2f, falloff: f32, levels: u32) -> f32 {
  let d = abs(offset)-halfSize;
  let outside = max(d.x,d.y);
  if (falloff==0.0) { return select(0.0,1.0,outside<=0.0); }
  return steppedGradient(1.0-outside/falloff,levels);
}

// Integrate the staircase as a sum of unit jumps. The crossed thresholds
// form an arithmetic progression: use their mean, not two nearly equal areas.
export fn steppedGradientFiltered(value:f32, width:f32, levels:u32) -> f32 {
  if(width<=0.0){return steppedGradient(value,levels);}
  let n=f32(max(levels,2u)-1u);
  let ends=floor(saturate(value+vec2f(-.5,.5)*width)*n+.5);
  if(ends.x==ends.y){return ends.x/n;}
  let midpoint=(ends.x+ends.y)*.5/n;
  return mix(ends.x,ends.y,saturate(.5+(value-midpoint)/width))/n;
}
export fn steppedGradientBoxFiltered(offset:vec2f, halfSize:vec2f, falloff:f32, width:f32, levels:u32) -> f32 {
  if(width<=0.0){return steppedGradientBox(offset,halfSize,falloff,levels);}
  let d=abs(offset)-halfSize;
  let outside=max(d.x,d.y);
  if(falloff==0.0){return saturate(.5-outside/width);}
  return steppedGradientFiltered(1.0-outside/falloff,width/falloff,levels);
}
