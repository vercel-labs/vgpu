'use client';

import { useEffect, useRef, useState } from 'react';
import { createPageRenderer } from '../../page-support/renderer';
import { reefCamera } from './reef';
import { meta } from "./meta";
import { createReefPicture } from './demo/picture';

export function Example() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const counter = useRef<HTMLOutputElement>(null);
  const camera = useRef({...reefCamera});
  const [paused,setPaused] = useState(false);
  const freeze = useRef(false);
  useEffect(()=>{
    const element=canvas.current;
    if (!element) return;
    let elapsed=0;
    let previous=0;
    const intervals:number[]=[];
    freeze.current=matchMedia('(prefers-reduced-motion: reduce)').matches;
    setPaused(freeze.current);
    const renderer=createPageRenderer(element,'reef',async(gpu,out)=>{
      const picture=await createReefPicture(gpu,out,camera.current);
      return {
        encode(f,output,_t,dt) {
          // Measure actual callback spacing, not the capped simulation step.
          const now=performance.now();
          if (previous && !document.hidden && !freeze.current) {
            intervals.push(now-previous);
            if (intervals.length===60) {
              intervals.sort((a,b)=>a-b);
              const median=(intervals[29]!+intervals[30]!)/2;
              if (counter.current) counter.current.value=`${median.toFixed(2)} ms/frame`;
              intervals.length=0;
            }
          } else intervals.length=0;
          previous=now;
          const step=freeze.current?0:Math.min(dt,0.04);
          elapsed+=step;
          picture.encode(f,output,elapsed,step);
        },dispose:picture.dispose,
      };
    },meta.thumb.requiredLimits);
    void renderer.ready;
    return ()=>renderer.dispose();
  },[]);
  return <div className="relative h-full w-full overflow-hidden bg-black">
    <canvas aria-label="School over a coral reef" ref={canvas} className="h-full w-full touch-none" />
    <details className="absolute bottom-4 left-4 rounded-xl bg-black/60 p-3 text-sm text-white backdrop-blur-md">
      <summary className="cursor-pointer">Camera &amp; light</summary>
      {(['yaw','distance','pitch','light'] as const).map((key,i)=><label key={key} className="mt-2 flex justify-between gap-4 capitalize">{key}
        <input type="range" min={[-3.14,4,-0.32,0.48][i]} max={[3.14,23,0.55,1.8][i]} step="0.01" defaultValue={reefCamera[key]}
          onChange={event=>{camera.current[key]=event.currentTarget.valueAsNumber;}} />
      </label>)}
      <output ref={counter} aria-live="off" className="mt-2 block tabular-nums" />
      <button className="mt-2 underline" onClick={()=>{freeze.current=!paused;setPaused(!paused);}}>{paused?'Resume':'Pause'}</button>
    </details>
  </div>;
}
export default Example;
