/**
 * What a preview and the page around it tell each other. The preview marks its iframe `data-live` when
 * the scene is on screen and `data-uncovered` when it is slow, and the page marks it `data-paused`. A
 * mark cannot be missed the way a message sent before the other side listens can.
 *
 * An isolated preview (`headers` in `next.config.ts`) cannot reach the iframe it is in. It says the same
 * in messages, and each side asks once for what it may have missed.
 */
export type PreviewMark = 'data-live' | 'data-uncovered';

type PreviewMessage =
  | { type: 'vgpu-preview-mark'; mark: PreviewMark }
  | { type: 'vgpu-preview-marks?' }
  | { type: 'vgpu-preview-paused'; paused: boolean }
  | { type: 'vgpu-preview-paused?' };

const send = (to: Window | null | undefined, message: PreviewMessage) => to?.postMessage(message, window.location.origin);

/** The message in an event, if it comes from this site and that window. */
function messageFrom(event: MessageEvent, source: Window | null | undefined): PreviewMessage | undefined {
  if (event.origin !== window.location.origin || !source || event.source !== source) return;
  return event.data as PreviewMessage;
}

/** Whether a page frames this preview. */
export const isFramed = () => window.parent !== window;

const marks = new Set<PreviewMark>();

/** In the preview. One opened on its own, or rendered headless, has no frame and nothing happens. */
export function markFrame(mark: PreviewMark): void {
  if (window.frameElement) window.frameElement.setAttribute(mark, '');
  else if (isFramed()) {
    marks.add(mark);
    send(window.parent, { type: 'vgpu-preview-mark', mark });
  }
}

/** In the preview. Calls `setPaused` now and whenever the page pauses or plays. Returns what stops it. */
export function followFrame(setPaused: (paused: boolean) => void): () => void {
  const frame = window.frameElement;
  if (frame) {
    const follow = () => setPaused(frame.hasAttribute('data-paused'));
    const observer = new MutationObserver(follow);
    observer.observe(frame, { attributeFilter: ['data-paused'] });
    follow();
    return () => observer.disconnect();
  }
  const onMessage = (event: MessageEvent) => {
    const message = messageFrom(event, window.parent);
    if (message?.type === 'vgpu-preview-paused') setPaused(message.paused);
    if (message?.type === 'vgpu-preview-marks?') for (const mark of marks) send(window.parent, { type: 'vgpu-preview-mark', mark });
  };
  window.addEventListener('message', onMessage);
  send(window.parent, { type: 'vgpu-preview-paused?' });
  return () => window.removeEventListener('message', onMessage);
}

/** In the page. `frame` returns the iframe, which a restart replaces. Returns what stops it. */
export function linkPreview(frame: () => HTMLIFrameElement | null): () => void {
  const onMessage = (event: MessageEvent) => {
    const element = frame();
    const message = messageFrom(event, element?.contentWindow);
    if (message?.type === 'vgpu-preview-mark') element?.setAttribute(message.mark, '');
    if (message?.type === 'vgpu-preview-paused?') tellPaused(element, element?.hasAttribute('data-paused') ?? false);
  };
  window.addEventListener('message', onMessage);
  send(frame()?.contentWindow, { type: 'vgpu-preview-marks?' });
  return () => window.removeEventListener('message', onMessage);
}

/** In the page, beside the `data-paused` mark: the same for a preview that cannot see it. */
export function tellPaused(frame: HTMLIFrameElement | null, paused: boolean): void {
  send(frame?.contentWindow, { type: 'vgpu-preview-paused', paused });
}
