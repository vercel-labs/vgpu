struct View { size: vec2f, time: f32, normals: u32 }
@group(0) @binding(0) var<uniform> view: View;
// Isometric paper blocks. The faces share a colour; only normals mark the folds.
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let uv = (p.xy - .5*view.size)/min(view.size.y,view.size.x*.6);
  var g = vec4f(0,0,1,20);
  var paint = vec3f(.045,.093,.144);
  for (var i=0; i<3; i++) {
    let offset = vec2f((f32(i)-1.)*.46,select(-.11,.14,i==1));
    let q = uv-offset-vec2f(.027*sin(view.time+f32(i)),0);
    let h = max(abs(q.x)*1.1547,abs(q.y)+abs(q.x)*.57735);
    if (h<.314) {
      let top = q.y<-.57735*abs(q.x);
      let n = select(vec3f(sign(q.x)*.707,.408,.577),vec3f(0,-.816,.577),top);
      g = vec4f(normalize(n),12.-4.*f32(i));
      paint = array(vec3f(.12,.64,.63),vec3f(.98,.37,.21),vec3f(1.,.74,.28))[i];
    }
  }
  return select(vec4f(paint,1),g,view.normals==1u);
}
