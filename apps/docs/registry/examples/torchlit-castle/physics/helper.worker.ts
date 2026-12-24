import { helpEngine, type EngineShare } from './engine';

/** One more physics thread. It says "ready" once and never returns to its event loop. */
self.onmessage = ({ data }: MessageEvent<{ share: EngineShare; thread: number }>) => {
  helpEngine(data.share, data.thread, () => self.postMessage('ready'));
};
