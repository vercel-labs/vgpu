'use client';

import { useEffect, useRef, useState } from 'react';
import { createPageRenderer } from '../../page-support/renderer';
import { reefCamera } from './reef';
import { meta } from "./meta";
import { createReefPicture } from './demo/picture';
import { orbitControls } from './demo/orbit-controls';

// The sliders' ranges double as the drag limits, so both inputs agree on what is reachable.
const LIMITS={minPitch:-0.32,maxPitch:0.55,minDistance:4,maxDistance:23};
const KEYS=['yaw','distance','pitch'] as const;
/** The angle equal to `angle` modulo 2π that lies nearest `near`, so a slider never sends the camera the long way round. */
const nearestTurn=(angle:number,near:number)=>angle+2*Math.PI*Math.round((near-angle)/(2*Math.PI));
/** Yaw folded into the slider's (-π, π]. */
const wrap=(angle:number)=>angle-2*Math.PI*Math.round(angle/(2*Math.PI));

export function Example() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const counter = useRef<HTMLOutputElement>(null);
  const camera = useRef({...reefCamera});
  const [paused,setPaused] = useState(false);
  const freeze = useRef(false);
  const sliders = useRef<Partial<Record<'yaw'|'distance'|'pitch',HTMLInputElement|null>>>({});
  const orbit = useRef<ReturnType<typeof orbitControls>|null>(null);
  useEffect(()=>{
    const element=canvas.current;
    if (!element) return;
    let elapsed=0;
    let previous=0;
    const intervals:number[]=[];
    freeze.current=matchMedia('(prefers-reduced-motion: reduce)').matches;
    setPaused(freeze.current);
    // Drag and wheel move the same camera as the sliders: input writes a goal, each frame eases toward it.
    const controls=orbitControls(element,{yaw:reefCamera.yaw,pitch:reefCamera.pitch,distance:reefCamera.distance},{limits:LIMITS});
    orbit.current=controls;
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
          const rig=controls.update(dt);
          const view=camera.current;
          view.yaw=rig.yaw; view.pitch=rig.pitch; view.distance=rig.distance;
          for (const key of KEYS) {
            const input=sliders.current[key];
            const value=key==='yaw'?wrap(controls.goal.yaw):controls.goal[key];
            if (input && document.activeElement!==input && Math.abs(input.valueAsNumber-value)>0.005) input.valueAsNumber=value;
          }
          const step=freeze.current?0:Math.min(dt,0.04);
          elapsed+=step;
          picture.encode(f,output,elapsed,step);
        },dispose:picture.dispose,
      };
    },meta.thumb.requiredLimits);
    void renderer.ready;
    return ()=>{
      orbit.current=null;
      controls.dispose();
      renderer.dispose();
    };
  },[]);
  return <div className="relative h-full w-full overflow-hidden bg-black">
    <canvas aria-label="School over a coral reef. Drag to orbit, scroll or pinch to zoom." tabIndex={0} ref={canvas} className="h-full w-full touch-none" />
    <details className="absolute bottom-4 left-4 rounded-xl bg-black/60 p-3 text-sm text-white backdrop-blur-md">
      <summary className="cursor-pointer">Camera &amp; light</summary>
      {(['yaw','distance','pitch','light'] as const).map((key,i)=><label key={key} className="mt-2 flex justify-between gap-4 capitalize">{key}
        <input type="range" min={[-3.14,4,-0.32,0.48][i]} max={[3.14,23,0.55,1.8][i]} step="0.01" defaultValue={reefCamera[key]}
          ref={key==='light'?undefined:input=>{sliders.current[key]=input;}}
          onChange={event=>{
            const value=event.currentTarget.valueAsNumber;
            const goal=orbit.current?.goal;
            if (key==='light' || !goal) camera.current[key]=value;
            else if (key==='yaw') goal.yaw=nearestTurn(value,goal.yaw);
            else goal[key]=value;
          }} />
      </label>)}
      <output ref={counter} aria-live="off" className="mt-2 block tabular-nums" />
      <button className="mt-2 underline" onClick={()=>{freeze.current=!paused;setPaused(!paused);}}>{paused?'Resume':'Pause'}</button>
    </details>
  </div>;
}
export default Example;
