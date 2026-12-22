// Keep frozen v1 downloads and their original previews intact. The live
// catalogue and registry API omit these scenes; old gallery links redirect.
export const retiredExamples = Object.freeze({
  "fft-ocean-surface": "realistic-ocean",
});

export function isActiveRegistryItem({ kind, slug }) {
  return kind !== "example" || !Object.hasOwn(retiredExamples, slug);
}
