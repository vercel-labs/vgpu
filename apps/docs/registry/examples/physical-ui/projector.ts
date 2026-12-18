// A PortalGL `Projector` for vgpu: it turns the DOM controls registered with
// `dynamicCanvas.track(element, spec)` into surfaces in canvas CSS pixels.
//
// PortalGL's DynamicCanvas moves the canvas (`absolute` mode: it scrolls with
// the content and is re-centred on the viewport every frame) and emits the
// scroll sample it used. `update()` runs right after that, inside
// `dynamicCanvas.update()`, so every surface is placed with exactly the offset
// the canvas was translated by and the shadow cannot drift from its element.
//
// Each host is measured relative to the canvas's containing block (the
// scrolled content): one getBoundingClientRect batch whenever a ResizeObserver
// reports a layout change, never per frame. PortalGL's own `tracked.rect`
// measures against window scroll, which is always 0 inside this example's
// scroll root (see README.md), so the adapter keeps PortalGL's tracker for the
// host's lifecycle and measures in content space itself.

import type { DynamicCanvas, ProjectionBinding, Projector, TrackedElement } from 'portalgl';

import type { Rect, Surface, SurfaceKind, SurfaceState } from './surfaces';

export interface SurfaceSpec {
  readonly kind: SurfaceKind;
  /** The store setting or preset this surface shows; panels have none. */
  readonly control?: string;
}

const EMPTY: Rect = { x: 0, y: 0, width: 0, height: 0 };

export class SurfaceBinding implements ProjectionBinding, Surface {
  readonly state: SurfaceState = { hover: 0, press: 0, value: 0, active: 0 };
  /** Box in canvas CSS px for the current frame. */
  rect: Rect = EMPTY;
  /** Box relative to the scrolled content, refreshed on layout changes. */
  content: Rect | null = null;
  private done = false;

  constructor(
    readonly tracked: TrackedElement,
    readonly kind: SurfaceKind,
    readonly control: string | undefined,
    private readonly release: (binding: SurfaceBinding) => void,
  ) {}

  get element(): HTMLElement | null {
    return this.tracked.el;
  }

  get destroyed(): boolean {
    return this.done;
  }

  destroy(): void {
    if (this.done) return;
    this.done = true;
    this.release(this);
    this.tracked.destroy();
  }
}

export class SurfaceProjector implements Projector {
  private dc: DynamicCanvas<SurfaceProjector> | null = null;
  private readonly bindings = new Set<SurfaceBinding>();
  private readonly observer: ResizeObserver;
  private offFrame: (() => void) | null = null;
  private scrollY = 0;
  private done = false;
  /** Content-space y of the canvas's top edge in the current frame. */
  canvasTop = 0;

  /** `content` is the canvas's containing block: the element that scrolls with the page. */
  constructor(private readonly content: HTMLElement) {
    this.observer = new ResizeObserver(() => this.measure());
    this.observer.observe(content);
  }

  get destroyed(): boolean {
    return this.done;
  }

  get surfaces(): ReadonlySet<SurfaceBinding> {
    return this.bindings;
  }

  attach(dc: DynamicCanvas): void {
    if (this.done) throw new Error('SurfaceProjector has been destroyed.');
    if (this.dc && this.dc !== dc) throw new Error('SurfaceProjector is attached to another DynamicCanvas.');
    if (this.dc) return;
    this.dc = dc as DynamicCanvas<SurfaceProjector>;
    // The scroll sample DynamicCanvas positions the canvas with, before projection.
    this.offFrame = dc.on('frame', (scrollY) => {
      this.scrollY = scrollY;
    });
  }

  bind(tracked: TrackedElement, spec?: unknown): SurfaceBinding {
    if (this.done) throw new Error('SurfaceProjector has been destroyed.');
    const { kind, control } = spec as SurfaceSpec;
    const element = tracked.el;
    if (!element) throw new Error('Track a mounted element.');
    const binding = new SurfaceBinding(tracked, kind, control, (released) => {
      this.bindings.delete(released);
      if (released.element) this.observer.unobserve(released.element);
    });
    this.bindings.add(binding);
    this.observer.observe(element);
    return binding;
  }

  /** Re-measure every host now, e.g. after fonts load. */
  measure(): void {
    if (this.done || !this.bindings.size) return;
    const origin = this.content.getBoundingClientRect();
    for (const binding of this.bindings) {
      const box = binding.element?.getBoundingClientRect();
      binding.content = box && box.width > 0 && box.height > 0
        ? { x: box.left - origin.left, y: box.top - origin.top, width: box.width, height: box.height }
        : null;
    }
  }

  update(): void {
    const dc = this.dc;
    if (this.done || !dc) return;
    // In absolute mode the canvas sits at `scrollY - padding * viewport height`
    // in the content; geometry.canvas.top is that overscan as a negative offset.
    this.canvasTop = this.scrollY + dc.geometry.canvas.top;
    for (const binding of this.bindings) {
      const box = binding.content;
      binding.rect = box ? { x: box.x, y: box.y - this.canvasTop, width: box.width, height: box.height } : EMPTY;
    }
  }

  destroy(): void {
    if (this.done) return;
    this.done = true;
    this.offFrame?.();
    this.offFrame = null;
    this.observer.disconnect();
    for (const binding of [...this.bindings]) binding.destroy();
    this.dc = null;
  }
}
