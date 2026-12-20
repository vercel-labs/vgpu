export const cases = [
  { query: 'distance field', expected: ['primitive:jump-flood'], group: 'Terms' },
  {
    query: 'distance field contour ink drawing',
    expected: ['primitive:jump-flood', 'primitive:filtered-stripe-mask'],
    group: 'Terms',
  },
  {
    query: 'contour lines',
    expected: ['primitive:jump-flood', 'primitive:filtered-stripe-mask'],
    group: 'Terms',
  },
  {
    query: 'topographic contour',
    expected: ['primitive:jump-flood', 'primitive:filtered-stripe-mask'],
    group: 'Terms',
  },
  {
    query: 'posterize',
    expected: [
      'primitive:flow-xdog-lines',
      'primitive:anisotropic-kuwahara',
      'primitive:stepped-gradient',
    ],
    group: 'Terms',
  },
  {
    query: 'image filter posterize',
    expected: [
      'primitive:flow-xdog-lines',
      'primitive:anisotropic-kuwahara',
      'primitive:stepped-gradient',
    ],
    group: 'Terms',
  },
  { query: 'kuwahara', expected: ['primitive:anisotropic-kuwahara'], group: 'Terms' },
  { query: 'whitecaps', expected: ['primitive:jacobian-foam'], group: 'Terms' },
  {
    query: 'ocean sunset sky reflection',
    expected: ['example:realistic-ocean', 'primitive:microfacet-water'],
    group: 'Terms',
  },
  { query: 'neon', expected: ['example:glowing-type', 'primitive:pyramid-bloom'], group: 'Terms' },
  { query: 'fog', expected: ['primitive:froxel-volumetric-fog'], group: 'Terms' },
  { query: 'ocean', expected: ['example:realistic-ocean', 'primitive:fft-ocean'], group: 'Terms' },
  { query: 'soft rim on velvet', expected: ['primitive:charlie-sheen'], group: 'Descriptions' },
  { query: 'out of focus lights', expected: ['primitive:bokeh-gather-dof'], group: 'Descriptions' },
  { query: 'circular scratches in steel', expected: ['primitive:brushed-grain'], group: 'Descriptions' },
  {
    query: 'plant sways in a breeze',
    expected: ['primitive:length-preserving-wind-bend'],
    group: 'Descriptions',
  },
  { query: 'glow around bright pixels', expected: ['primitive:pyramid-bloom'], group: 'Descriptions' },
  {
    query: 'rain carving river channels',
    expected: ['primitive:virtual-pipe-erosion'],
    group: 'Descriptions',
  },
  { query: 'random numbers per pixel', expected: ['primitive:pcg-hash'], group: 'Descriptions' },
  { query: 'oil slick colors', expected: ['primitive:thin-film-iridescence'], group: 'Descriptions' },
  { query: 'moving dust in swirling air', expected: ['primitive:curl-noise'], group: 'Descriptions' },
  {
    query: 'water stains that slowly fade',
    expected: ['primitive:wetting-history'],
    group: 'Descriptions',
  },
  { query: 'shadows sharper near contact', expected: ['primitive:pcss-shadows'], group: 'Descriptions' },
  {
    query: 'light through a leaf',
    expected: ['primitive:thickness-translucency'],
    group: 'Descriptions',
  },
];

export function enabled(env: Record<string, string | undefined>) {
  return env.VERCEL_ENV === 'preview' && env.VERCEL_GIT_COMMIT_REF === 'astra/registry-search-preview';
}

// The model receives catalogue entries followed by queries, in one fixed batch.
export function rankVectors(ids: string[], vectors: number[][], queryCount: number) {
  if (vectors.length !== ids.length + queryCount) throw new Error('Incomplete batch');
  const unit = vectors.map((v) => {
    const length = Math.hypot(...v);
    if (v.length !== vectors[0].length || !length || !Number.isFinite(length))
      throw new Error('Invalid vector');
    return v.map((x) => x / length);
  });
  return unit.slice(ids.length).map((query) =>
    ids
      .map((id, i) => ({
        id,
        score: unit[i].reduce((sum, x, j) => sum + x * query[j], 0),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((hit) => hit.id),
  );
}

export type Baseline = {
  count: number;
  rows: ((typeof cases)[number] & { keywords: string[] })[];
};
export type Result = { matches: string[][]; tokens: number; ms: number };
