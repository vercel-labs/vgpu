import GUI from 'lil-gui';
import { clock, frame, frameLoop, init, surface, type Gpu } from 'vgpu';
import { createNightStreet, initial, modes } from '../night-street';

export function mountStreet(canvas: HTMLCanvasElement) {
  let gpu: Gpu | undefined;
  let gui: GUI | undefined;
  const listeners = new AbortController();
  const { signal } = listeners;
  function dispose() {
    if (signal.aborted) return;
    listeners.abort();
    gui?.destroy();
    gpu?.dispose();
  }
  async function start() {
    const device = await init();
    if (signal.aborted) return device.dispose();
    gpu = device;
    const output = surface(device,canvas,{ dpr:1 });
    const scene = await createNightStreet(device,output.size);
    if (signal.aborted) return;
    const state = { ...initial };
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    gui = new GUI({ container:canvas.parentElement!,title:'Night street',width:205 });
    Object.assign(gui.domElement.style,{ position:'absolute',top:'12px',right:'12px' });
    gui.add(state,'mode',[...modes]).name('Anti-aliasing').listen();
    gui.add(state,'half').name('Half resolution');
    gui.add(state,'shadows').name('Soft shadows');
    gui.add(state,'slide',-1.8,1.8,0.01).name('Sidestep');
    gui.add(state,'zoom',0.8,2.4,0.01).name('Zoom');
    gui.add(state,'yaw',-0.55,0.55,0.001).name('Yaw').listen();
    gui.add(state,'pitch',-0.3,0.42,0.001).name('Pitch').listen();
    gui.close();
    function turn(dx: number,dy: number) {
      state.yaw = Math.min(0.55,Math.max(-0.55,state.yaw+dx));
      state.pitch = Math.min(0.42,Math.max(-0.3,state.pitch+dy));
    }
    canvas.addEventListener('pointerdown',e => canvas.setPointerCapture(e.pointerId),{ signal });
    canvas.addEventListener('pointermove',e => {
      if (canvas.hasPointerCapture(e.pointerId)) turn(-e.movementX/canvas.clientWidth,e.movementY/canvas.clientHeight);
    },{ signal });
    canvas.addEventListener('keydown',e => {
      if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      turn(0.025*(Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft')),
        0.025*(Number(e.key==='ArrowUp')-Number(e.key==='ArrowDown')));
    },{ signal });
    if (new URLSearchParams(location.search).has('measure')) {
      const results = [];
      for (const half of [false,true]) {
        for (const mode of modes) {
          const samples = [];
          for (let i = 0; i < 70; i++) {
            if (signal.aborted) return;
            const start = performance.now();
            frame(device,f => scene.encode(f,output,i/60,{ ...initial,half,mode }));
            await device.settled();
            if (i >= 10) samples.push(performance.now()-start);
          }
          samples.sort((a,b) => a-b);
          results.push({ mode,half,median:(samples[29]!+samples[30]!)/2,p95:samples[56] });
        }
      }
      const info = device.gpu.adapterInfo;
      canvas.dataset.measure = JSON.stringify({ size:output.size, vendor:info?.vendor,architecture:info?.architecture,results });
    }
    const ticks = clock(device);
    let time = 0;
    frameLoop(device,f => {
      if (signal.aborted) return;
      if (!reduced.matches) time += Math.min(ticks.deltaTime,0.1);
      scene.encode(f,output,time,state);
    });
  }
  void start().catch(error => {
    if (signal.aborted) return;
    dispose();
    throw error;
  });
  return dispose;
}
