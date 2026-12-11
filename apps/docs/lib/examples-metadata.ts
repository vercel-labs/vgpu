import { newestFirst } from './example-added-on';
import { exampleThumbs } from './example-thumbs.generated';
import type { ExampleMeta, ExampleMetaDefinition } from './example-meta';
import { exampleSlugs, type ExampleSlug } from './example-slugs';

import { meta as holographicCardMeta } from '../examples/holographic-card/meta';
import { meta as gradientMeta } from '../examples/gradient/meta';
import { meta as triangleLedFrontMeta } from '../examples/triangle-led-front/meta';
import { meta as antiAliasingMeta } from '../examples/anti-aliasing/meta';
import { meta as blackHoleMeta } from '../examples/black-hole/meta';
import { meta as optimizedBlackHoleMeta } from '../examples/optimized-black-hole/meta';
import { meta as earthMeta } from '../examples/earth/meta';
import { meta as atmosphereMeta } from '../examples/atmosphere/meta';
import { meta as fluidMeta } from '../examples/fluid/meta';
import { meta as instancedRenderingMeta } from '../examples/instanced-rendering/meta';
import { meta as batchRenderingMeta } from '../examples/batch-rendering/meta';
import { meta as fftOceanMeta } from '../examples/fft-ocean/meta';
import { meta as fftOceanSurfaceMeta } from '../examples/fft-ocean-surface/meta';
import { meta as raymarchedFractalMeta } from '../examples/raymarched-fractal/meta';
import { meta as glassFractalMeta } from '../examples/glass-fractal/meta';
import { meta as environmentMapMeta } from '../examples/environment-map/meta';
import { meta as transmissionMeta } from '../examples/transmission/meta';
import { meta as clippingMeta } from '../examples/clipping/meta';
import { meta as matcapMeta } from '../examples/matcap/meta';
import { meta as videoToTextureMeta } from '../examples/video-to-texture/meta';
import { meta as radianceCascadesMeta } from '../examples/radiance-cascades/meta';
import { meta as agentRadianceCascadesMeta } from '../examples/agent-radiance-cascades/meta';
import { meta as nextjsFlareMeta } from '../examples/nextjs-flare/meta';
import { meta as depthEstimationMeta } from '../examples/depth-estimation/meta';
import { meta as mnistClassifierMeta } from '../examples/mnist-classifier/meta';
import { meta as airPaintingMeta } from '../examples/air-painting/meta';
import { meta as tslExportsMeta } from '../examples/tsl-exports/meta';
import { meta as threeTslMeta } from '../examples/three-tsl/meta';
import { meta as particleOrbitMeta } from '../examples/particle-orbit/meta';
import { meta as typegpuLiquidGlassMeta } from '../examples/typegpu-liquid-glass/meta';
import { meta as adaptiveQualityMeta } from '../examples/adaptive-quality/meta';
import { meta as glassSculptureMeta } from '../examples/glass-sculpture/meta';
import { meta as spiralGalaxyMeta } from '../examples/spiral-galaxy/meta';
import { meta as liquidLayoutMeta } from '../examples/liquid-layout/meta';
import { meta as springChoreographyMeta } from '../examples/spring-choreography/meta';
import { meta as modularCityMeta } from '../examples/modular-city/meta';
import { meta as kineticSculptureMeta } from '../examples/kinetic-sculpture/meta';
import { meta as marbleMachineMeta } from '../examples/marble-machine/meta';
import { meta as mechanicalGardenMeta } from '../examples/mechanical-garden/meta';
import { meta as physicalUiMeta } from '../examples/physical-ui/meta';
import { meta as chromeBurstMeta } from '../examples/chrome-burst/meta';

const rawMetadata = {
  gradient: gradientMeta,
  'holographic-card': holographicCardMeta,
  'triangle-led-front': triangleLedFrontMeta,
  'anti-aliasing': antiAliasingMeta,
  'black-hole': blackHoleMeta,
  'optimized-black-hole': optimizedBlackHoleMeta,
  earth: earthMeta,
  atmosphere: atmosphereMeta,
  fluid: fluidMeta,
  'instanced-rendering': instancedRenderingMeta,
  'batch-rendering': batchRenderingMeta,
  'fft-ocean': fftOceanMeta,
  'fft-ocean-surface': fftOceanSurfaceMeta,
  'raymarched-fractal': raymarchedFractalMeta,
  'glass-fractal': glassFractalMeta,
  'environment-map': environmentMapMeta,
  transmission: transmissionMeta,
  clipping: clippingMeta,
  matcap: matcapMeta,
  'video-to-texture': videoToTextureMeta,
  'radiance-cascades': radianceCascadesMeta,
  'agent-radiance-cascades': agentRadianceCascadesMeta,
  'nextjs-flare': nextjsFlareMeta,
  'depth-estimation': depthEstimationMeta,
  'mnist-classifier': mnistClassifierMeta,
  'air-painting': airPaintingMeta,
  'tsl-exports': tslExportsMeta,
  'three-tsl': threeTslMeta,
  'particle-orbit': particleOrbitMeta,
  'typegpu-liquid-glass': typegpuLiquidGlassMeta,
  'adaptive-quality': adaptiveQualityMeta,
  'glass-sculpture': glassSculptureMeta,
  'spiral-galaxy': spiralGalaxyMeta,
  'liquid-layout': liquidLayoutMeta,
  'spring-choreography': springChoreographyMeta,
  'modular-city': modularCityMeta,
  'kinetic-sculpture': kineticSculptureMeta,
  'marble-machine': marbleMachineMeta,
  'mechanical-garden': mechanicalGardenMeta,
  'physical-ui': physicalUiMeta,
  'chrome-burst': chromeBurstMeta,
} satisfies Record<ExampleSlug, ExampleMetaDefinition>;

function withThumbnails(meta: ExampleMetaDefinition): ExampleMeta {
  return {
    ...meta,
    thumbnail: exampleThumbs[meta.slug]?.card,
    hero: exampleThumbs[meta.slug]?.hero,
  };
}

export const exampleMetadataBySlug = {
  gradient: withThumbnails(rawMetadata.gradient),
  'holographic-card': withThumbnails(rawMetadata['holographic-card']),
  'triangle-led-front': withThumbnails(rawMetadata['triangle-led-front']),
  'anti-aliasing': withThumbnails(rawMetadata['anti-aliasing']),
  'black-hole': withThumbnails(rawMetadata['black-hole']),
  'optimized-black-hole': withThumbnails(rawMetadata['optimized-black-hole']),
  earth: withThumbnails(rawMetadata.earth),
  atmosphere: withThumbnails(rawMetadata.atmosphere),
  fluid: withThumbnails(rawMetadata.fluid),
  'instanced-rendering': withThumbnails(rawMetadata['instanced-rendering']),
  'batch-rendering': withThumbnails(rawMetadata['batch-rendering']),
  'fft-ocean': withThumbnails(rawMetadata['fft-ocean']),
  'fft-ocean-surface': withThumbnails(rawMetadata['fft-ocean-surface']),
  'raymarched-fractal': withThumbnails(rawMetadata['raymarched-fractal']),
  'glass-fractal': withThumbnails(rawMetadata['glass-fractal']),
  'environment-map': withThumbnails(rawMetadata['environment-map']),
  transmission: withThumbnails(rawMetadata.transmission),
  clipping: withThumbnails(rawMetadata.clipping),
  matcap: withThumbnails(rawMetadata.matcap),
  'video-to-texture': withThumbnails(rawMetadata['video-to-texture']),
  'radiance-cascades': withThumbnails(rawMetadata['radiance-cascades']),
  'agent-radiance-cascades': withThumbnails(rawMetadata['agent-radiance-cascades']),
  'nextjs-flare': withThumbnails(rawMetadata['nextjs-flare']),
  'depth-estimation': withThumbnails(rawMetadata['depth-estimation']),
  'mnist-classifier': withThumbnails(rawMetadata['mnist-classifier']),
  'air-painting': withThumbnails(rawMetadata['air-painting']),
  'tsl-exports': withThumbnails(rawMetadata['tsl-exports']),
  'three-tsl': withThumbnails(rawMetadata['three-tsl']),
  'particle-orbit': withThumbnails(rawMetadata['particle-orbit']),
  'typegpu-liquid-glass': withThumbnails(rawMetadata['typegpu-liquid-glass']),
  'adaptive-quality': withThumbnails(rawMetadata['adaptive-quality']),
  'glass-sculpture': withThumbnails(rawMetadata['glass-sculpture']),
  'spiral-galaxy': withThumbnails(rawMetadata['spiral-galaxy']),
  'liquid-layout': withThumbnails(rawMetadata['liquid-layout']),
  'spring-choreography': withThumbnails(rawMetadata['spring-choreography']),
  'modular-city': withThumbnails(rawMetadata['modular-city']),
  'kinetic-sculpture': withThumbnails(rawMetadata['kinetic-sculpture']),
  'marble-machine': withThumbnails(rawMetadata['marble-machine']),
  'mechanical-garden': withThumbnails(rawMetadata['mechanical-garden']),
  'physical-ui': withThumbnails(rawMetadata['physical-ui']),
  'chrome-burst': withThumbnails(rawMetadata['chrome-burst']),
} satisfies Record<ExampleSlug, ExampleMeta>;

export const examplesMetadata = exampleSlugs.map((slug) => exampleMetadataBySlug[slug]);

/** The gallery's display order: the most recently added example first. */
export const examplesNewestFirst = newestFirst(examplesMetadata);

export function getExampleMetadata(slug: string): ExampleMeta | undefined {
  return exampleMetadataBySlug[slug as ExampleSlug];
}
