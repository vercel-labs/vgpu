import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const ORIGIN = 'https://vgpu.sh';
type Listener = (event: { origin: string; source: unknown; data: unknown }) => void;

/** As much of a window as messages need. They arrive at once. */
function fakeWindow() {
  const listeners = new Set<Listener>();
  return {
    location: { origin: ORIGIN },
    frameElement: null as unknown,
    parent: undefined as unknown,
    addEventListener: (_type: string, listener: Listener) => void listeners.add(listener),
    removeEventListener: (_type: string, listener: Listener) => void listeners.delete(listener),
    receive(data: unknown, source: unknown, origin = ORIGIN) {
      for (const listener of [...listeners]) listener({ origin, source, data });
    },
    get listening() { return listeners.size; },
  };
}
function fakeFrame(contentWindow: unknown) {
  const attributes = new Set<string>();
  return {
    contentWindow,
    setAttribute: (name: string) => void attributes.add(name),
    removeAttribute: (name: string) => void attributes.delete(name),
    hasAttribute: (name: string) => attributes.has(name),
  };
}

let page: ReturnType<typeof fakeWindow>, preview: ReturnType<typeof fakeWindow>, frame: ReturnType<typeof fakeFrame>;
let lib: typeof import('./preview-frame');
/** Runs code as if it were in that window. */
function inside<T>(self: typeof page, run: () => T): T {
  const before = globalThis.window;
  vi.stubGlobal('window', self);
  try {
    return run();
  } finally {
    vi.stubGlobal('window', before);
  }
}

beforeEach(async () => {
  vi.resetModules();
  page = fakeWindow();
  preview = fakeWindow();
  page.parent = page;
  // Each side holds one handle for the other, and messages arrive with that same handle as their source.
  const toPage: unknown = { postMessage: (data: unknown) => inside(page, () => page.receive(data, toPreview)) };
  const toPreview: unknown = { postMessage: (data: unknown) => inside(preview, () => preview.receive(data, toPage)) };
  preview.parent = toPage;
  frame = fakeFrame(toPreview);
  lib = await import('./preview-frame');
});
afterEach(() => vi.unstubAllGlobals());

const link = () => inside(page, () => lib.linkPreview(() => frame as unknown as HTMLIFrameElement));
const press = (paused: boolean) => inside(page, () => {
  if (paused) frame.setAttribute('data-paused');
  else frame.removeAttribute('data-paused');
  lib.tellPaused(frame as unknown as HTMLIFrameElement, paused);
});

it('marks its own frame when it can reach it', () => {
  preview.frameElement = frame;
  inside(preview, () => lib.markFrame('data-live'));
  expect(frame.hasAttribute('data-live')).toBe(true);
});

it('has the page mark the frame of an isolated preview', () => {
  link();
  inside(preview, () => lib.markFrame('data-uncovered'));
  expect(frame.hasAttribute('data-uncovered')).toBe(true);
  expect(frame.hasAttribute('data-live')).toBe(false);
});

it('tells a page that starts to listen late what it missed', () => {
  inside(preview, () => {
    lib.followFrame(() => {});
    lib.markFrame('data-live');
  });
  expect(frame.hasAttribute('data-live')).toBe(false);
  link();
  expect(frame.hasAttribute('data-live')).toBe(true);
});

it('pauses and plays an isolated preview, also one that loads after the button was pressed', () => {
  link();
  press(true);
  const states: boolean[] = [];
  const stop = inside(preview, () => lib.followFrame((paused) => states.push(paused)));
  expect(states).toEqual([true]);
  press(false);
  press(true);
  expect(states).toEqual([true, false, true]);
  inside(preview, stop);
  expect(preview.listening).toBe(0);
});

it('ignores other sites and other windows', () => {
  link();
  const mark = { type: 'vgpu-preview-mark', mark: 'data-live' };
  inside(page, () => {
    page.receive(mark, frame.contentWindow, 'https://example.com');
    page.receive(mark, {});
    page.receive(undefined, frame.contentWindow);
  });
  expect(frame.hasAttribute('data-live')).toBe(false);
});

it('leaves a preview alone that nobody frames', () => {
  preview.parent = preview;
  inside(preview, () => {
    expect(lib.isFramed()).toBe(false);
    expect(() => lib.markFrame('data-live')).not.toThrow();
  });
});
