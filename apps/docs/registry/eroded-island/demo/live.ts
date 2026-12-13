import GUI from 'lil-gui';
import { clock, frame, frameLoop, init, surface, type Gpu } from 'vgpu';
import { createIsland, initial } from '../island';

export function mountIsland(canvas: HTMLCanvasElement) {
  const listeners = new AbortController();
  const {signal} = listeners;
  let gpu: Gpu | undefined;
  let scene: Awaited<ReturnType<typeof createIsland>> | undefined;
  let panel: GUI | undefined;
  function dispose() {
    if (signal.aborted) return;
    listeners.abort();
    panel?.destroy();
    scene?.dispose();
    gpu?.dispose();
  }
  async function start() {
    const device = await init();
    if (signal.aborted) return device.dispose();
    gpu = device;
    const output = surface(device,canvas,{dpr:1});
    const island = await createIsland(device,output.size);
    if (signal.aborted) return island.dispose();
    scene = island;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const options = {...initial,fly:!reduced};
    const gui = new GUI({container:canvas.parentElement!,title:'Eroded island',width:205});
    panel = gui;
    Object.assign(gui.domElement.style,{position:'absolute',top:'12px',right:'12px'});
    gui.add(options,'fly').name('Fly');
    gui.add(options,'range',690,1750,1).name('Orbit radius (m)').listen();
    gui.add(options,'height',40,420,1).name('Altitude (m)');
    gui.add(options,'yaw',-Math.PI,Math.PI,0.01).name('Orbit').listen();
    gui.add(options,'pitch',-0.3,0.8,0.01).name('Look down').listen();
    gui.add(options,'rain',0,0.18,0.005).name('Rain (m/s)');
    gui.close();
    canvas.addEventListener('pointerdown',e => canvas.setPointerCapture(e.pointerId),{signal});
    canvas.addEventListener('pointermove',e => {
      if (!canvas.hasPointerCapture(e.pointerId)) return;
      options.yaw = Math.atan2(Math.sin(options.yaw-e.movementX*0.005),Math.cos(options.yaw-e.movementX*0.005));
      options.pitch = Math.max(-0.3,Math.min(0.8,options.pitch+e.movementY*0.003));
    },{signal});
    if (new URLSearchParams(location.search).has('measure')) {
      const samples = [];
      for (let i=0;i<70 && !signal.aborted;i++) {
        const start = performance.now();
        frame(device,f => island.encode(f,output,i/60,options));
        await device.settled();
        if (i>=10) samples.push(performance.now()-start);
      }
      if (signal.aborted) return;
      samples.sort((a,b)=>a-b);
      canvas.dataset.measure = JSON.stringify({size:output.size,median:samples[30],p95:samples[57]});
    }
    const ticks = clock(device);
    let time = 0;
    frameLoop(device,f => {
      if (signal.aborted || document.hidden) return;
      if (!reduced || options.fly || options.rain>0) time += Math.min(ticks.deltaTime,0.05);
      island.encode(f,output,time,options);
    });
  }
  void start().catch(error => { if (!signal.aborted) { dispose(); throw error; } });
  return dispose;
}
