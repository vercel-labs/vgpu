'use client';

import { useEffect, useRef, useState } from 'react';
import { frame, frameLoop, init, surface, type Gpu } from 'vgpu';
import { createSign, initialView } from './glowing-type';

const clamp = (n:number) => Math.max(0,Math.min(1,n));
type Drag = { id:number; key:'first'|'second'|'pan'; dx:number; dy:number };

export function Example() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef(initialView());
  const drag = useRef<Drag | null>(null);
  const [settings,setSettings] = useState(initialView);
  const [error,setError] = useState(false);
  const change = (updates: Partial<typeof settings>) => {
    Object.assign(view.current,updates);
    setSettings({...view.current});
  };
  useEffect(() => {
    const node = canvas.current!;
    let disposed = false;
    let gpu: Gpu | undefined;
    let visible = true;
    const observer = new IntersectionObserver(entries => { visible = !!entries[0]?.isIntersecting; });
    observer.observe(node);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const run = async () => {
      const device = await init();
      if (disposed) { device.dispose(); return; }
      gpu = device;
      void device.lost.then(() => { if (!disposed) setError(true); });
      const output = surface(device,node,{dpr:[1,2]});
      const sign = createSign(device);
      if (new URLSearchParams(location.search).has('measure')) {
        // Diagnostic only. End-to-end wall time, not a GPU timestamp.
        const samples: number[] = [];
        for (let i=0;i<70;i++) {
          if (disposed) return;
          const start = performance.now();
          frame(device,f => sign.encode(f,output,0,view.current));
          await device.settled();
          if (i>=10) samples.push(performance.now()-start);
        }
        samples.sort((a,b)=>a-b);
        node.dataset.frameMs = JSON.stringify({size:output.size,median:(samples[29]!+samples[30]!)/2,p95:samples[56]});
      }
      if (disposed) return;
      let time = 0, last = performance.now();
      frameLoop(device,f => {
        const now = performance.now();
        if (visible && !document.hidden) {
          if (!reduced.matches) time += Math.min(0.1,(now-last)/1000);
          sign.encode(f,output,time,view.current);
        }
        last = now;
      });
    };
    void run().catch(() => { if (!disposed) { gpu?.dispose(); setError(true); } });
    return () => { disposed = true; observer.disconnect(); gpu?.dispose(); };
  },[]);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black text-white">
      <canvas ref={canvas} tabIndex={0} aria-label="Glowing haze sign. Drag a disc to block light or drag the background to pan. Arrow keys move the first disc, Shift and arrows the second."
        className="block h-full w-full cursor-grab touch-none active:cursor-grabbing focus-visible:outline-2 focus-visible:-outline-offset-4"
        onPointerDown={event => {
          if (drag.current) return;
          const el = event.currentTarget;
          const r = el.getBoundingClientRect();
          const x = event.clientX-r.left, y = event.clientY-r.top;
          const span = Math.min(r.width,r.height);
          const radius = span*0.078;
          const key = (['first','second'] as const).find(k => {
            const [u,v] = view.current[k];
            return Math.hypot(x-u*r.width,y-r.height/2-(v-0.5)*span) <= Math.max(22,radius*(k==='first'?1:0.68));
          }) ?? 'pan';
          const [u,v] = view.current[key];
          drag.current = {id:event.pointerId,key,dx:u-x/r.width,dy:v-(y-r.height/2)/(key==='pan'?r.height:span)};
          el.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => {
          const active = drag.current;
          if (!active || active.id!==event.pointerId) return;
          const r = event.currentTarget.getBoundingClientRect();
          const x = (event.clientX-r.left)/r.width+active.dx;
          const span = active.key==='pan' ? r.height : Math.min(r.width,r.height);
          const y = (event.clientY-r.top-r.height/2)/span+active.dy;
          view.current[active.key] = active.key==='pan' ? [x,y] : [clamp(x),0.5+(clamp(0.5+(y-0.5)*span/r.height)-0.5)*r.height/span];
        }}
        onLostPointerCapture={() => { drag.current = null; }}
        onKeyDown={event => {
          if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)) return;
          event.preventDefault();
          const key = event.shiftKey ? 'second' : 'first';
          const [x,y] = view.current[key];
          view.current[key] = [clamp(x+(event.key==='ArrowLeft'?-0.02:event.key==='ArrowRight'?0.02:0)),
            clamp(y+(event.key==='ArrowUp'?-0.02:event.key==='ArrowDown'?0.02:0))];
        }} />
      {error && <p role="alert" className="absolute inset-x-0 top-1/2 text-center">WebGPU unavailable. Reload to retry.</p>}
      <details className="absolute top-4 right-4 rounded-xl border border-white/15 bg-black/60 px-4 py-2 text-sm backdrop-blur-md">
        <summary className="cursor-pointer">Controls</summary>
        <div className="grid gap-3 py-3">
          <label className="grid gap-1">Zoom<input type="range" min="0.6" max="3" step="0.05" value={settings.zoom} onChange={e=>change({zoom:e.target.valueAsNumber})}/></label>
          <label className="grid gap-1">Fog<input type="range" min="0" max="3" step="0.05" value={settings.density} onChange={e=>change({density:e.target.valueAsNumber})}/></label>
          <button type="button" className="rounded border border-white/25 py-1" onClick={()=>change(initialView())}>Reset</button>
        </div>
      </details>
    </div>
  );
}

export default Example;
