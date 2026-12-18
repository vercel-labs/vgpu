'use client';

import { useEffect, useRef } from 'react';
import { createLiveCoast } from './demo/live';

export function Example() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const live = createLiveCoast(ref.current);
    void live.ready;
    return live.dispose;
  }, []);
  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <style>{`
        .coast-controls.lil-closed { width: 38px !important; border-radius: 8px; overflow: hidden; }
        .coast-controls.lil-closed > button.lil-title { height: 38px; font-size: 0; justify-content: center; }
        .coast-controls.lil-closed > button.lil-title::before {
          content: ''; margin: 0; width: 18px; height: 18px; transform: none;
          background: radial-gradient(circle at 30% 25%, white 2px, transparent 2.5px),
            radial-gradient(circle at 70% 75%, white 2px, transparent 2.5px),
            linear-gradient(transparent 22%, white 22% 28%, transparent 28% 72%, white 72% 78%, transparent 78%);
        }
        .coast-controls > button:focus-visible { outline: 2px solid white; outline-offset: -3px; }
      `}</style>
      <canvas ref={ref} tabIndex={0} aria-label="Rocky coast. Drag or use arrow keys to look around; scroll to move vertically."
        className="block h-full w-full touch-none focus-visible:outline-2 focus-visible:-outline-offset-2" />
    </div>
  );
}

export default Example;
