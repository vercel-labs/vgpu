import GUI from 'lil-gui';
import { init, surface, clock, frameLoop, type Gpu } from 'vgpu';
import { createEveningGust, phases, type Lighting } from './scene';
const icons = {
  Night: 'M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z',
  Sunrise: 'M2 18h20M5 21h14M6 18a6 6 0 0 1 12 0M12 9V2m-3 3 3-3 3 3M3 10l2 2m16-2-2 2',
  Day: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
};
function lightingPicker(select: (name: Lighting) => void) {
  const bar = document.createElement('div');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Time of day');
  bar.style.cssText =
    'position:absolute;top:12px;left:50%;transform:translateX(-50%);display:flex;padding:3px;border:1px solid #ffffff38;border-radius:24px;background:#11151ed9;backdrop-filter:blur(10px);box-shadow:0 2px 8px #0003';
  const buttons = (Object.keys(icons) as Lighting[]).map((name) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = name;
    button.setAttribute('aria-label', name);
    button.style.cssText =
      'display:grid;place-items:center;width:36px;height:36px;border:0;border-radius:50%;cursor:pointer;outline-offset:2px';
    button.innerHTML = `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
    button.onclick = () => {
      select(name);
      for (const b of buttons) {
        const on = b === button;
        b.setAttribute('aria-pressed', String(on));
        b.style.background = on ? '#fff4da' : 'transparent';
        b.style.color = on ? '#20202a' : '#ffffffdc';
      }
    };
    bar.append(button);
    return button;
  });
  buttons[0]!.click();
  return bar;
}
export function mount(canvas: HTMLCanvasElement) {
  let disposed = false,
    gpu: Gpu | undefined,
    panel: GUI | undefined;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let lighting = 0,
    from = 0,
    targetPhase = 0,
    elapsed = 0,
    duration = 0;
  const picker = lightingPicker((name) => {
    if (targetPhase === phases[name]) return;
    from = lighting;
    targetPhase = phases[name];
    elapsed = 0;
    duration = Math.max(0.35, 1.5 * Math.abs(targetPhase - from));
  });
  const state = {
    paused: reduced.matches,
    stepped: true,
    ao: true,
    speed: 1,
  };
  const events = new AbortController();
  async function start() {
    const device = await init();
    if (disposed) return device.dispose();
    gpu = device;
    device.onError((error) => {
      if (!disposed) throw error;
    });
    void device.lost.then((info) => {
      if (!disposed) throw new Error(`Evening gust: ${info.message}`);
    });
    const output = surface(device, canvas, { dpr: 1 });
    const scene = await createEveningGust(device, output);
    if (disposed) return;
    panel = new GUI({ title: 'Evening gust', container: canvas.parentElement!, width: 202 });
    Object.assign(panel.domElement.style, { position: 'absolute', right: '12px', top: '12px' });
    panel.close();
    canvas.parentElement!.append(picker);
    const layout = () => {
      panel!.domElement.style.top = canvas.clientWidth < 560 ? '64px' : '12px';
    };
    const observer = new ResizeObserver(layout);
    observer.observe(canvas);
    layout();
    events.signal.addEventListener('abort', () => observer.disconnect());
    const ticks = clock(device);
    let time = 0,
      previous = '';
    panel.add(state, 'speed', 0, 2, 0.05).name('Speed');
    panel.add(state, 'stepped').name('Stepped light');
    panel.add(state, 'ao').name('Ambient occlusion');
    panel.add(state, 'paused').name('Pause');
    let x = 0,
      y = 0,
      goalX = 0,
      goalY = 0;
    const center = () => {
      goalX = goalY = 0;
    };
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType !== 'mouse') return;
        const rect = canvas.getBoundingClientRect();
        goalX = (2 * (e.clientX - rect.left)) / rect.width - 1;
        goalY = 1 - (2 * (e.clientY - rect.top)) / rect.height;
      },
      { signal: events.signal },
    );
    canvas.addEventListener('pointerleave', center, { signal: events.signal });
    window.addEventListener('blur', center, { signal: events.signal });
    frameLoop(device, (f) => {
      if (disposed) return;
      if (!state.paused && previous) time += Math.min(ticks.deltaTime, 0.05) * state.speed;
      const follow = 1 - Math.exp(-1.65 * Math.min(ticks.deltaTime, 0.05));
      x = Math.abs(goalX - x) < 0.0005 ? goalX : x + (goalX - x) * follow;
      y = Math.abs(goalY - y) < 0.0005 ? goalY : y + (goalY - y) * follow;
      if (lighting !== targetPhase) {
        elapsed += Math.min(0.1, ticks.deltaTime);
        const u = reduced.matches ? 1 : Math.min(1, elapsed / duration);
        lighting = u === 1 ? targetPhase : from + (targetPhase - from) * u * u * (3 - 2 * u);
      }
      const key = `${output.size}:${time}:${state.stepped}:${state.ao}:${x}:${y}:${lighting}`;
      if (key !== previous) scene.encode(f, output, time, state.stepped, [x, y], state.ao, lighting);
      previous = key;
    });
  }
  void start().catch((error) => {
    if (!disposed) throw error;
  });
  return () => {
    disposed = true;
    picker.remove();
    events.abort();
    panel?.destroy();
    gpu?.dispose();
  };
}
