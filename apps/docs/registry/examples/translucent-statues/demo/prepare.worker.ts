// Downloads a statue and prepares it for the bake: seconds of work that would freeze the page.
import { buffersOf, prepareBakedSubsurface } from '../../../baked-subsurface/prepare';
import { unpackModel } from '../model';

self.addEventListener('message', async ({ data: url }: MessageEvent<string>) => {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    const { proxy, ...model } = await unpackModel(await response.arrayBuffer());
    const prepared = prepareBakedSubsurface(proxy ? { ...proxy, detail: model } : model);
    const transfer = [model.positions, model.normals, model.indices].map((array) => array.buffer as ArrayBuffer);
    self.postMessage({ model: { ...model, prepared } }, { transfer: [...transfer, ...buffersOf(prepared)] });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
});
// Bundlers may load this file after the worker has started, so the page waits for this before it asks.
self.postMessage({ ready: true });
