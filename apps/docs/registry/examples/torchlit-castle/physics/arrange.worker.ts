import { arrangeRefitBvh } from '../../../refit-bvh/arrange';

/** Where the bodies are now goes in, and a better arrangement of the ray tree comes out. */
self.onmessage = ({ data }: MessageEvent<{ boxes: Float32Array; slots: number; build: number }>) => {
  const order = arrangeRefitBvh(data.boxes, data.slots);
  (self as unknown as Worker).postMessage({ order, build: data.build }, [order.buffer]);
};
