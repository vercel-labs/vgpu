import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { SurfaceProjector } from './projector';

const observers: { callback: () => void; observed: Set<unknown>; disconnect: ReturnType<typeof vi.fn> }[] = [];

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observed = new Set<unknown>();
      disconnect = vi.fn();
      constructor(readonly callback: () => void) {
        observers.push(this);
      }
      observe(target: unknown) {
        this.observed.add(target);
      }
      unobserve(target: unknown) {
        this.observed.delete(target);
      }
    },
  );
});

afterEach(() => {
  observers.length = 0;
  vi.unstubAllGlobals();
});

function element(left: number, top: number, width: number, height: number) {
  const box = { left, top, width, height };
  return { box, getBoundingClientRect: () => box } as unknown as HTMLElement & { box: typeof box };
}

function tracked(el: HTMLElement) {
  return { el, destroy: vi.fn() };
}

function dynamicCanvas(canvasTop: number) {
  const listeners = new Set<(scrollY: number) => void>();
  return {
    geometry: { canvas: { left: 0, top: canvasTop, width: 800, height: 900 } },
    on: vi.fn((_event: string, listener: (scrollY: number) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
    emitFrame: (scrollY: number) => listeners.forEach((listener) => listener(scrollY)),
    listeners,
  };
}

test('places hosts in canvas space with the scroll sample the canvas moved by', () => {
  // The scrolled content's box moves with the scroll; hosts are measured against it.
  const content = element(0, -300, 800, 2000);
  const key = element(40, -100, 120, 80);
  const projector = new SurfaceProjector(content);
  const dc = dynamicCanvas(-150);
  projector.attach(dc as never);
  const binding = projector.bind(tracked(key) as never, { kind: 'key', control: 'noon' });
  projector.measure();
  expect(binding.content).toEqual({ x: 40, y: 200, width: 120, height: 80 });

  // DynamicCanvas puts the canvas at scrollY + geometry.canvas.top in the content.
  dc.emitFrame(300);
  projector.update();
  expect(projector.canvasTop).toBe(150);
  expect(binding.rect).toEqual({ x: 40, y: 50, width: 120, height: 80 });

  // Scrolling moves the canvas and the host together: the host never re-measures.
  dc.emitFrame(420);
  projector.update();
  expect(binding.rect.y).toBe(200 - (420 - 150));
  expect(binding.kind).toBe('key');
  expect(binding.control).toBe('noon');
});

test('re-measures every host on any observed resize', () => {
  const content = element(0, 0, 800, 2000);
  const panel = element(20, 30, 500, 300);
  const projector = new SurfaceProjector(content);
  projector.attach(dynamicCanvas(0) as never);
  const binding = projector.bind(tracked(panel) as never, { kind: 'panel' });
  const observer = observers[0]!;
  expect(observer.observed.has(content)).toBe(true);
  expect(observer.observed.has(panel)).toBe(true);
  panel.box.top = 60;
  observer.callback();
  expect(binding.content?.y).toBe(60);
  // A collapsed host contributes nothing until it has a size again.
  panel.box.width = 0;
  observer.callback();
  expect(binding.content).toBeNull();
});

test('bindings release their host and tracker; destroy is terminal and idempotent', () => {
  const content = element(0, 0, 800, 2000);
  const projector = new SurfaceProjector(content);
  const dc = dynamicCanvas(0);
  projector.attach(dc as never);
  const first = tracked(element(0, 0, 10, 10));
  const second = tracked(element(0, 20, 10, 10));
  const a = projector.bind(first as never, { kind: 'key' });
  projector.bind(second as never, { kind: 'switch' });
  a.destroy();
  a.destroy();
  expect(first.destroy).toHaveBeenCalledOnce();
  expect(projector.surfaces.size).toBe(1);
  expect(observers[0]!.observed.has(first.el)).toBe(false);

  projector.destroy();
  projector.destroy();
  expect(second.destroy).toHaveBeenCalledOnce();
  expect(projector.surfaces.size).toBe(0);
  expect(observers[0]!.disconnect).toHaveBeenCalledOnce();
  expect(dc.listeners.size).toBe(0);
  expect(projector.destroyed).toBe(true);
  expect(() => projector.bind(tracked(element(0, 0, 1, 1)) as never, { kind: 'key' })).toThrow(/destroyed/);
});

test('belongs to one DynamicCanvas', () => {
  const projector = new SurfaceProjector(element(0, 0, 10, 10));
  const dc = dynamicCanvas(0);
  projector.attach(dc as never);
  projector.attach(dc as never);
  expect(dc.on).toHaveBeenCalledOnce();
  expect(() => projector.attach(dynamicCanvas(0) as never)).toThrow(/another DynamicCanvas/);
});
