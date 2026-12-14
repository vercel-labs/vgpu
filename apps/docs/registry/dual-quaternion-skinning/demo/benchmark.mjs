import { init } from 'vgpu/node';
import { readFileSync } from 'node:fs';
const gpu = await init();
const d = gpu.gpu;
try {
  const code =
    readFileSync(new URL('../dual-quaternion-skinning.wgsl', import.meta.url), 'utf8').replaceAll(
      'export ',
      '',
    ) +
    `
@group(0) @binding(0) var<storage,read> bones:array<DualQuaternion>;
@group(0) @binding(1) var<storage,read_write> out:array<vec4f>;
@compute @workgroup_size(64) fn cs(@builtin(global_invocation_id) id:vec3u){let i=id.x; if(i>=100000u){return;}
 let k=i%125u;
 let q=dualQuaternionBlend(array(bones[k],bones[k+1u],bones[k+2u],bones[k+3u]),vec4f(.4,.3,.2,.1));
 out[2u*i]=vec4f(dualQuaternionTransform(q,vec3f(f32(i),1,0)),1);
 out[2u*i+1u]=vec4f(dualQuaternionNormal(q,vec3f(0,1,0)),0);

}`;
  const m = d.createShaderModule({ code });
  for (const msg of (await m.getCompilationInfo()).messages)
    if (msg.type === 'error') throw Error(msg.message);
  const bones = d.createBuffer({ size: 4096, usage: 128 | 8 });
  const a = new Float32Array(1024);
  for (let i = 0; i < 128; i++) {
    a[i * 8] = Math.sin(i);
    a[i * 8 + 3] = Math.cos(i);
  }
  d.queue.writeBuffer(bones, 0, a);
  const output = d.createBuffer({ size: 3200000, usage: 128 });
  const p = await d.createComputePipelineAsync({ layout: 'auto', compute: { module: m } });
  const g = d.createBindGroup({
    layout: p.getBindGroupLayout(0),
    entries: [bones, output].map((buffer, binding) => ({ binding, resource: { buffer } })),
  });
  let times = [];
  for (let i = -10; i < 100; i++) {
    let t = performance.now();
    let e = d.createCommandEncoder();
    let pass = e.beginComputePass();
    pass.setPipeline(p);
    pass.setBindGroup(0, g);
    pass.dispatchWorkgroups(1563);
    pass.end();
    d.queue.submit([e.finish()]);
    await d.queue.onSubmittedWorkDone();
    if (i >= 0) times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  console.log('100k vertices, median encode through queue completion (ms):', (times[49] + times[50]) / 2);
} finally {
  gpu.dispose();
}
