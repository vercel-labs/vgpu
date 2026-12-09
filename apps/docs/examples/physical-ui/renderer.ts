// One vgpu canvas paints every control of the panel. The DOM owns layout,
// text, focus and input; PortalGL's DynamicCanvas keeps the canvas riding the
// example's scroll root (`absolute` mode, with overscan) and the vgpu
// projector turns each control's box into a surface record in the same frame.
// Per frame, inside frameLoop: scroll sample → canvas translate → surface
// boxes → springs → storage buffer + uniforms → field, occlusion and shade
// passes. React only re-renders when a setting changes.

import { DynamicCanvas } from 'portalgl';
import { clock, frameLoop, init, surface, type FrameLoopHandle, type Gpu, type Surface as GpuSurface } from 'vgpu';

import {
  approach,
  blackBody,
  calm,
  depthScale,
  HOVER,
  lampHeight,
  lampExposure,
  lampPower,
  PRESS,
  stepSpring,
  TRAVEL,
  VALUE,
  type Spring,
  type SpringConfig,
} from './dynamics';
import { createPipeline, type Pipeline } from './pipeline';
import { SurfaceProjector, type SurfaceBinding, type SurfaceSpec } from './projector';
import { kelvin, type PanelState, type PanelStore, type SwitchKey, type ValueKey } from './store';
import { isSurfaceKind, MAX_SURFACES, packSurfaces, SURFACE_FLOATS } from './surfaces';

export interface RendererOptions {
  readonly canvas: HTMLCanvasElement;
  /** The example's scroll root: PortalGL reads its scroll offset and size. */
  readonly scroller: HTMLElement;
  /** The scrolled content and the canvas's containing block. */
  readonly content: HTMLElement;
  readonly store: PanelStore;
}

/** Overscan above and below the viewport, as a fraction of its height. */
const PADDING = 0.25;

interface Motion {
  hover: Spring;
  press: Spring;
  value: Spring;
  active: Spring;
}

interface Lamp {
  x: number;
  y: number;
  z: number;
  placed: boolean;
}

const VALUE_KEYS = new Set<string>(['temperature', 'height', 'intensity', 'depth']);
const SWITCH_KEYS = new Set<string>(['shadows', 'occlusion', 'gloss', 'follow']);

function spring(value = 0): Spring {
  return { value, velocity: 0 };
}

/** What a surface shows for the current settings: its value and whether it is lit. */
export function surfaceTargets(kind: SurfaceBinding['kind'], control: string | undefined, state: PanelState) {
  if (!control) return { value: 0, active: 0 };
  if ((kind === 'slider' || kind === 'knob') && VALUE_KEYS.has(control)) {
    return { value: state[control as ValueKey], active: 0 };
  }
  if (kind === 'switch' && SWITCH_KEYS.has(control)) {
    const on = state[control as SwitchKey] ? 1 : 0;
    return { value: on, active: on };
  }
  if (kind === 'key') return { value: 0, active: state.preset === control ? 1 : 0 };
  return { value: 0, active: 0 };
}

function bestEffort(cleanup: () => void): void {
  try {
    cleanup();
  } catch {
    // Teardown must run to completion even when one step throws.
  }
}

export function createRenderer({ canvas, scroller, content, store }: RendererOptions) {
  let disposed = false;
  let gpu: Gpu | undefined;
  let output: GpuSurface | undefined;
  let pipeline: Pipeline | undefined;
  let dc: DynamicCanvas<SurfaceProjector> | undefined;
  let projector: SurfaceProjector | undefined;
  let loop: FrameLoopHandle | undefined;
  let reducedQuery: MediaQueryList | undefined;
  let reduced = false;

  const data = new Float32Array(MAX_SURFACES * SURFACE_FLOATS);
  const motion = new WeakMap<SurfaceBinding, Motion>();
  const lamp: Lamp = { x: 0, y: 0, z: lampHeight(store.getState().height), placed: false };
  const settled = {
    temperature: store.getState().temperature,
    intensity: store.getState().intensity,
    depth: store.getState().depth,
  };

  /** Phase of the idle drift: it only advances while no mouse is over the demo and nothing is pressed or focused. */
  let drift = 0;
  /** Mouse over the demo: its position in the scroll root's viewport and on screen, CSS px. */
  let pointer: { x: number; y: number; clientX: number; clientY: number } | null = null;
  let hovered: Element | null = null;
  let pressed: Element | null = null;
  let keyPressed: Element | null = null;

  const surfaceOf = (target: EventTarget | null): HTMLElement | null => {
    const host = (target as Element | null)?.closest?.<HTMLElement>('[data-surface]') ?? null;
    return host && host.dataset.surface !== 'panel' && scroller.contains(host) ? host : null;
  };

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'touch') {
      hovered = null;
      return;
    }
    const box = scroller.getBoundingClientRect();
    pointer = { x: event.clientX - box.left, y: event.clientY - box.top, clientX: event.clientX, clientY: event.clientY };
    hovered = surfaceOf(event.target);
  };
  // Content scrolling under a resting mouse changes what it hovers.
  const onScroll = () => {
    if (!pointer || typeof document.elementFromPoint !== 'function') return;
    hovered = surfaceOf(document.elementFromPoint(pointer.clientX, pointer.clientY));
  };
  const onPointerLeave = () => {
    pointer = null;
    hovered = null;
  };
  const onPointerDown = (event: PointerEvent) => {
    pressed = surfaceOf(event.target);
    if (event.pointerType !== 'touch') onPointerMove(event);
  };
  const onPointerUp = () => {
    pressed = null;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.repeat || (event.key !== ' ' && event.key !== 'Enter')) return;
    const host = surfaceOf(event.target);
    if (host && (host.dataset.surface === 'key' || host.dataset.surface === 'switch')) keyPressed = host;
  };
  const onKeyUp = () => {
    keyPressed = null;
  };
  const onBlur = () => {
    keyPressed = null;
  };
  const onReducedMotion = () => {
    reduced = reducedQuery?.matches ?? false;
  };

  const config = (base: SpringConfig) => (reduced ? calm(base) : base);

  const focusedSurface = (): SurfaceBinding | undefined => {
    const active = typeof document === 'undefined' ? null : document.activeElement;
    if (!active || !scroller.contains(active) || !active.matches(':focus-visible')) return undefined;
    const host = active.closest('[data-surface]');
    for (const binding of projector?.surfaces ?? []) if (binding.element === host) return binding;
    return undefined;
  };

  const stepSurfaces = (state: PanelState, dt: number) => {
    for (const binding of projector?.surfaces ?? []) {
      let springs = motion.get(binding);
      const targets = surfaceTargets(binding.kind, binding.control, state);
      if (!springs) {
        springs = { hover: spring(), press: spring(), value: spring(targets.value), active: spring(targets.active) };
        motion.set(binding, springs);
      }
      const element = binding.element;
      const { state: out } = binding;
      out.hover = stepSpring(springs.hover, element === hovered ? 1 : 0, dt, config(HOVER));
      out.press = stepSpring(springs.press, element === pressed || element === keyPressed ? 1 : 0, dt, config(PRESS));
      out.value = stepSpring(springs.value, targets.value, dt, config(binding.kind === 'switch' ? TRAVEL : VALUE));
      out.active = stepSpring(springs.active, targets.active, dt, config(HOVER));
    }
  };

  /** `viewport` is the scroll root's box in canvas space: the lamp hangs in the room, not on the content. */
  const stepLamp = (state: PanelState, dt: number, viewport: { left: number; top: number; width: number; height: number }) => {
    const { width, height } = viewport;
    // Without a mouse over the demo the lamp drifts slowly across the top of
    // the view; the drift holds still while anything is hovered, pressed or focused.
    const focused = focusedSurface();
    if (!pointer && !hovered && !pressed && !keyPressed && !focused) drift += dt * (reduced ? 0.06 : 0.16);
    const orbit = drift;
    let cx = width * (0.5 + 0.36 * Math.cos(orbit));
    let cy = viewport.top + height * (0.3 + 0.16 * Math.sin(orbit * 1.6));
    let tau = 0.8;
    if (state.follow && pointer) {
      cx = pointer.x;
      cy = viewport.top + pointer.y;
      tau = 0.07;
    } else if (focused && focused.rect.width > 0) {
      // Keyboard focus: park the lamp just above and left of the focused control.
      cx = focused.rect.x + focused.rect.width * 0.3;
      cy = focused.rect.y - 40;
      tau = 0.25;
    }
    if (!lamp.placed) {
      lamp.x = cx;
      lamp.y = cy;
      lamp.placed = true;
    }
    lamp.x = approach(lamp.x, cx, dt, tau);
    lamp.y = approach(lamp.y, cy, dt, tau);
    lamp.z = approach(lamp.z, lampHeight(state.height), dt, 0.12);
    settled.temperature = approach(settled.temperature, state.temperature, dt, 0.12);
    settled.intensity = approach(settled.intensity, state.intensity, dt, 0.12);
    settled.depth = approach(settled.depth, state.depth, dt, 0.12);
  };

  const render = (currentFrame: Parameters<Parameters<typeof frameLoop>[1]>[0]) => {
    if (disposed || !gpu || !output || !pipeline || !dc || !projector) return;
    const dt = Math.min(Math.max(clock(gpu).deltaTime, 0), 0.05);
    // Samples the scroll offset, re-centres the canvas on the viewport and
    // places every surface with that same offset (projector.update()).
    dc.update();
    const state = store.getState();
    stepSurfaces(state, dt);
    // geometry.clip is the visible viewport in canvas-local coordinates.
    stepLamp(state, dt, dc.geometry.clip);
    const count = packSurfaces(data, projector.surfaces);
    pipeline.update({
      surfaces: data,
      count,
      lamp: [lamp.x, lamp.y, lamp.z],
      color: blackBody(kelvin(settled.temperature)),
      power: lampPower(settled.intensity),
      exposure: lampExposure(lamp.z),
      depth: depthScale(settled.depth),
      shadows: state.shadows,
      occlusion: state.occlusion,
      gloss: state.gloss,
      origin: [0, projector.canvasTop],
    });
    pipeline.encode(currentFrame, output);
  };

  const registerSurfaces = () => {
    if (!dc) return;
    for (const element of content.querySelectorAll<HTMLElement>('[data-surface]')) {
      const kind = element.dataset.surface;
      if (!isSurfaceKind(kind)) continue;
      const spec: SurfaceSpec = { kind, control: element.dataset.control };
      dc.track(element, spec);
    }
    projector?.measure();
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const cleanup of [
      () => loop?.stop(),
      () => reducedQuery?.removeEventListener('change', onReducedMotion),
      () => {
        scroller.removeEventListener('pointermove', onPointerMove);
        scroller.removeEventListener('pointerdown', onPointerDown);
        scroller.removeEventListener('pointerleave', onPointerLeave);
        scroller.removeEventListener('keydown', onKeyDown);
        scroller.removeEventListener('keyup', onKeyUp);
        scroller.removeEventListener('focusout', onBlur);
        scroller.removeEventListener('scroll', onScroll);
      },
      () => {
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
      },
      // Restores the canvas styles PortalGL owned and releases its trackers.
      () => dc?.destroy(),
      () => gpu?.dispose(),
    ]) {
      bestEffort(cleanup);
    }
  };

  const initialize = async () => {
    const nextGpu = await init();
    if (disposed) {
      nextGpu.dispose();
      return;
    }
    gpu = nextGpu;

    // PortalGL sizes the canvas (viewport + overscan) and positions it inside
    // the scrolled content; the scroll root stands in for the page.
    dc = new DynamicCanvas<SurfaceProjector>({
      canvas,
      padding: PADDING,
      defaultMode: 'absolute',
      scrollGetter: () => scroller.scrollTop,
      scrollListener: (callback) => {
        scroller.addEventListener('scroll', callback, { passive: true });
        return () => scroller.removeEventListener('scroll', callback);
      },
      viewportGetter: () => ({ width: scroller.clientWidth, height: scroller.clientHeight }),
      viewportListener: (_viewport, callback) => {
        const observer = new ResizeObserver(() => callback());
        observer.observe(scroller);
        return () => observer.disconnect();
      },
    });
    projector = new SurfaceProjector(content);
    dc.setProjector(projector);

    // vgpu sizes the drawing buffer from the canvas's CSS box (set by PortalGL) × dpr.
    output = surface(gpu, canvas, { dpr: [1, 2] });
    pipeline = createPipeline(gpu, output.size, output.dpr);
    await pipeline.prewarm(output);
    if (disposed) return;

    const chain = pipeline;
    output.onResize(({ width, height, dpr }) => chain.resize([width, height], dpr));
    registerSurfaces();
    void document.fonts?.ready.then(() => {
      if (!disposed) projector?.measure();
    });

    reducedQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : undefined;
    reduced = reducedQuery?.matches ?? false;
    reducedQuery?.addEventListener('change', onReducedMotion);
    scroller.addEventListener('pointermove', onPointerMove);
    scroller.addEventListener('pointerdown', onPointerDown);
    scroller.addEventListener('pointerleave', onPointerLeave);
    scroller.addEventListener('keydown', onKeyDown);
    scroller.addEventListener('keyup', onKeyUp);
    scroller.addEventListener('focusout', onBlur);
    scroller.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    loop = frameLoop(gpu, render);
  };

  const ready = initialize().catch((error: unknown) => {
    const failedBeforeDispose = !disposed;
    dispose();
    if (failedBeforeDispose) throw error;
  });

  return { ready, dispose };
}
