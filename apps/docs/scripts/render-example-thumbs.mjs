import { existsSync, readdirSync } from 'node:fs';
import { copyFile, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { init, target } from 'vgpu/node';
import { comparePngSnapshot, writePng } from '@vgpu/cli/lib/snapshot/png.js';
import { docsRendererPlugins } from './esbuild-wgsl-plugin.mjs';

const args = parseArgs(process.argv.slice(2));
const docsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const collection = collections()[args.collection];
// The registry writes its previews by default (`registry:thumbs`); `--check` and `--preview-dir` say otherwise.
if (collection.writesByDefault && !args.check && !args.previewDir && !args.proofDir) args.update = true;
const outDir = args.proofDir ? path.resolve(args.proofDir)
  : args.previewDir ? path.resolve(args.previewDir)
  : path.join(docsDir, 'public', collection.publicDir);
const cacheDir = path.join(docsDir, '.thumbs-cache');
const rendererEntry = path.join(cacheDir, 'renderers-entry.ts');
const rendererBundle = path.join(cacheDir, 'renderers.mjs');
const docsDataEntry = path.join(cacheDir, 'docs-data-entry.ts');
const docsDataBundle = path.join(cacheDir, 'docs-data.mjs');

const cardSizes = { card: [1280, 720] };
const cardAndHeroSizes = { card: [1280, 720], hero: [1600, 900] };
const sizesFor = (item) => args.proofDir ? { proof: [160, 90] } : collection.sizesFor(item);

const minLumaVariance = 6;
const compareOptions = {
  pixelmatchThreshold: 0.1,
  maxDiffRatio: 0.02,
};
const aaModeNames = new Map([[0, 'off'], [1, 'msaa-4x'], [2, 'ssaa-2x'], [3, 'fxaa']]);

await mkdir(outDir, { recursive: true });
if (args.artifactDir) {
  await rm(args.artifactDir, { recursive: true, force: true });
  await mkdir(args.artifactDir, { recursive: true });
}
const items = await collection.list();
let selected = items.filter((item) => !args.only || item.id === args.only);
if (args.only && selected.length === 0) throw new Error(`Unknown ${collection.noun} '${args.only}'.`);
const changed = process.env.VGPU_REGISTRY_CHANGED;
if (collection.name === 'registry' && args.check && !args.only && changed && changed !== 'all') {
  const { affectedPreviews } = await import('../../../scripts/check-registry.mjs');
  const registry = items.map((item) => ({ ...item, slug: item.id, dir: path.join(docsDir, 'registry', item.id) }));
  selected = affectedPreviews(registry, JSON.parse(changed));
  console.log(`Checking ${selected.length}/${items.length} registry items including dependents.`);
}
const renderers = await loadRenderers(items.map((item) => item.id), selected.map((item) => item.id));

let failures = 0;
const comparisonSummary = [];

for (const example of selected) {
  const id = example.id;
  // Checks and options named after an example are the examples' own: a registry item that shares
  // a name (`fft-ocean`) gets none of them.
  const slug = collection.slugChecks ? id : undefined;
  const metaThumb = example.meta.thumb ?? {};

  const selectedSizes = args.fluidSoak && slug === 'fluid' ? { card: sizesFor(example).card } : sizesFor(example);
  for (const [kind, size] of Object.entries(selectedSizes)) {
    const output = path.join(outDir, `${id}.${kind}.png`);
    const result = await renderOne(renderers, example, size, metaThumb, output);
    const status = `${result.compare.status}${result.compare.ratio ? ` (${(result.compare.ratio * 100).toFixed(3)}%)` : ''}`;
    console.log(`- ${id}.${kind}: ${status}, variance=${result.variance.toFixed(2)}, bytes=${result.bytes}${result.aaMetrics ? `, ${formatAaMetrics(result.aaMetrics)}` : ''}${result.blackHoleMetrics ? `, black-hole=${JSON.stringify(result.blackHoleMetrics)}` : ''}${result.raymarchedFractalMetrics ? `, raymarched-fractal=${JSON.stringify(result.raymarchedFractalMetrics)}` : ''}${result.fftOceanMetrics ? `, fft-ocean=${JSON.stringify(result.fftOceanMetrics)}` : ''}${result.atmosphereMetrics ? `, atmosphere=${JSON.stringify(result.atmosphereMetrics)}` : ''}${result.fluidMetrics ? `, fluid=${JSON.stringify(result.fluidMetrics)}` : ''}${result.fluidState ? `, state=${JSON.stringify(result.fluidState)}` : ''}${result.radianceStats ? `, radiance-cascades=${JSON.stringify(result.radianceStats)}` : ''}`);
    comparisonSummary.push(`${id}.${kind}: ${status}, variance=${result.variance.toFixed(2)}`);
    if (args.fluidSoak && slug === 'fluid') {
      // State checkpoints are asserted by onStateValidated; the soak image is diagnostic only.
    } else if (args.fluidDrag && slug === 'fluid') {
      if ((result.compare.ratio ?? 0) < .08) throw new Error(`Fluid scripted drag changed only ${((result.compare.ratio ?? 0) * 100).toFixed(2)}% of pixels; need >=8%.`);
    } else if (['missing', 'different'].includes(result.compare.status)) failures++;
  }
}

await rm(cacheDir, { recursive: true, force: true });
if (args.artifactDir) await writeFile(path.join(args.artifactDir, 'summary.txt'), `${comparisonSummary.join('\n')}\n`);
if ((args.check || !args.update) && failures > 0) process.exitCode = 1;

async function renderOne(renderers, example, size, metaThumb, output) {
  const id = example.id;
  const slug = collection.slugChecks ? id : undefined;
  const gpu = await init({ requiredLimits: metaThumb.requiredLimits });
  try {
    const colorTarget = target(gpu, { size, format: 'rgba8unorm', label: `docs-${collection.name}-${id}` });
    const renderer = renderers[id];
    const aaModePixels = slug === 'anti-aliasing' ? new Map() : undefined;
    const blackHoleVariantPixels = slug === 'black-hole' ? new Map() : undefined;
    const raymarchedFractalVariantPixels = slug === 'raymarched-fractal' ? new Map() : undefined;
    const fftOceanVariantPixels = slug === 'fft-ocean' ? new Map() : undefined;
    const atmosphereVariantPixels = slug === 'atmosphere' ? new Map() : undefined;
    const variantPixels = blackHoleVariantPixels ?? raymarchedFractalVariantPixels ?? fftOceanVariantPixels ?? atmosphereVariantPixels;
    const modePixels = aaModePixels;
    let fluidState;
    let radianceStats;
    await renderer(gpu, colorTarget, {
        warmupFrames: args.proofDir ? (slug === 'fluid' ? 24 : 3) : (metaThumb.warmupFrames ?? 60),
        dt: metaThumb.dt ?? 1 / 60,
        time: metaThumb.time,
        publicAssetsRoot: path.join(docsDir, 'public'),
        onModeRendered: modePixels
          ? (mode, pixels) => modePixels.set(mode, pixels.slice())
          : undefined,
        onVariantRendered: variantPixels
          ? (variant, pixels) => variantPixels.set(variant, pixels.slice())
          : undefined,
        onIntermediateRendered: slug === 'fft-ocean' && process.env.VGPU_FFT_OCEAN_VARIANT_OUTPUT_DIR
          ? (kind, raw, mapSize) => writeFftOceanIntermediate(kind, raw, mapSize, process.env.VGPU_FFT_OCEAN_VARIANT_OUTPUT_DIR)
          : undefined,
        // Radiance cascades always render with the scripted strokes in the deterministic
        // path: `renderThumb` asserts its own stats, so a thumbnail that stops lighting
        // the grid, stops painting, or goes non-finite fails here.
        scriptedStroke: slug === 'radiance-cascades',
        scriptedDrag: slug === 'fluid' && args.fluidDrag,
        soak: slug === 'fluid' && args.fluidSoak,
        onStateValidated: slug === 'fluid'
          ? (stats) => { assertFluidState(stats); fluidState = stats; }
          : slug === 'radiance-cascades' ? (stats) => { radianceStats = stats; } : undefined,
      });
    const pixels = await colorTarget.color.read({ mipLevel: 0, region: "all" });
    const aaMetrics = aaModePixels && !args.proofDir ? assertAaMetrics(aaModePixels, size[0], size[1]) : undefined;
    const fluidMetrics = slug === 'fluid' && !args.proofDir && !args.fluidSoak && !args.fluidDrag
      ? assertFluidMetrics(pixels, size[0], size[1])
      : undefined;
    const blackHoleMetrics = blackHoleVariantPixels && !args.proofDir
      ? assertBlackHoleMetrics(blackHoleVariantPixels, pixels, size[0], size[1])
      : undefined;
    const raymarchedFractalMetrics = raymarchedFractalVariantPixels && !args.proofDir
      ? assertRaymarchedFractalMetrics(raymarchedFractalVariantPixels, pixels, size[0], size[1])
      : undefined;
    const fftOceanMetrics = fftOceanVariantPixels && !args.proofDir
      ? assertFftOceanMetrics(fftOceanVariantPixels, pixels, size[0], size[1])
      : undefined;
    const atmosphereMetrics = atmosphereVariantPixels && !args.proofDir
      ? assertAtmosphereMetrics(atmosphereVariantPixels, pixels, size[0], size[1])
      : undefined;
    if (aaModePixels && process.env.VGPU_AA_MODE_OUTPUT_DIR) {
      await writeAaModePngs(aaModePixels, size, path.basename(output, '.png').replace('anti-aliasing.', ''));
    }
    if (blackHoleVariantPixels && process.env.VGPU_BLACK_HOLE_VARIANT_OUTPUT_DIR) {
      await writeVariantPngs(blackHoleVariantPixels, pixels, size, path.basename(output, '.png').replace('black-hole.', ''), process.env.VGPU_BLACK_HOLE_VARIANT_OUTPUT_DIR);
    }
    if (raymarchedFractalVariantPixels && process.env.VGPU_RAYMARCHED_FRACTAL_VARIANT_OUTPUT_DIR) {
      await writeVariantPngs(raymarchedFractalVariantPixels, pixels, size, path.basename(output, '.png').replace('raymarched-fractal.', ''), process.env.VGPU_RAYMARCHED_FRACTAL_VARIANT_OUTPUT_DIR);
    }
    if (fftOceanVariantPixels && process.env.VGPU_FFT_OCEAN_VARIANT_OUTPUT_DIR) {
      await writeVariantPngs(fftOceanVariantPixels, pixels, size, path.basename(output, '.png').replace('fft-ocean.', ''), process.env.VGPU_FFT_OCEAN_VARIANT_OUTPUT_DIR);
    }
    const variance = lumaVariance(pixels);
    const diagnosticMode = args.fluidDrag || args.fluidSoak;
    const requiredVariance = args.proofDir ? 2 : (slug === 'fluid' ? 120 : slug === 'fft-ocean' ? 0.5 : minLumaVariance);
    if (!diagnosticMode && variance < requiredVariance) throw new Error(`${id} rendered an empty-looking thumbnail: luma variance ${variance.toFixed(2)} < ${requiredVariance}.`);
    // Proofs and previews are written as-is: neither is a baseline, so there is nothing to compare.
    const compare = args.proofDir || args.previewDir
      ? (await writePng(output, pixels, size[0], size[1]), { status: args.proofDir ? 'proof' : 'preview', ratio: 0 })
      : await comparePngSnapshot(output, pixels, size[0], size[1], { ...compareOptions, update: args.update && !diagnosticMode });
    await persistComparisonArtifacts(compare, pixels, size, output);
    const info = await stat(output).catch(() => undefined);
    return { compare, variance, bytes: info?.size ?? 0, aaMetrics, blackHoleMetrics, raymarchedFractalMetrics, fftOceanMetrics, atmosphereMetrics, fluidMetrics, fluidState, radianceStats };
  } finally {
    gpu.dispose();
  }
}

async function persistComparisonArtifacts(compare, pixels, size, baselinePath) {
  if (!args.artifactDir) return;
  const stem = path.basename(baselinePath, '.png');
  const actual = path.join(args.artifactDir, `${stem}.actual.png`);
  // The registry's committed previews are the CI container's renders, byte for byte: its artifact
  // keeps the render of a preview within tolerance too, so any of them can be committed from CI.
  if (compare.status === 'matched' && collection.artifactKeepsMatches) {
    await writePng(actual, pixels, size[0], size[1]);
    return;
  }
  if (!['missing', 'different'].includes(compare.status)) return;
  if (compare.status === 'different') {
    await Promise.all([
      copyFile(compare.actualPath, actual),
      copyFile(compare.diffPath, path.join(args.artifactDir, `${stem}.diff.png`)),
    ]);
  } else {
    await writePng(actual, pixels, size[0], size[1]);
  }
}

function lumaVariance(bytes) {
  let sum = 0;
  let sumSq = 0;
  const count = bytes.length / 4;
  for (let i = 0; i < bytes.length; i += 4) {
    const y = 0.2126 * bytes[i] + 0.7152 * bytes[i + 1] + 0.0722 * bytes[i + 2];
    sum += y;
    sumSq += y * y;
  }
  const mean = sum / count;
  return sumSq / count - mean * mean;
}

/**
 * Physical sanity checks on the golden-hour poster and its noon variant:
 * the noon zenith is blue, the golden-hour horizon is warmer than the noon horizon, and the sun moved the sky.
 */
function assertAtmosphereMetrics(variantPixels, poster, width, height) {
  const noon = variantPixels.get('noon');
  if (!noon) throw new Error('Atmosphere validation did not capture the noon variant.');
  const band = (pixels, y0, y1) => {
    const sum = [0, 0, 0];
    let count = 0;
    for (let y = Math.floor(y0 * height); y < Math.floor(y1 * height); y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      sum[0] += pixels[i]; sum[1] += pixels[i + 1]; sum[2] += pixels[i + 2];
      count++;
    }
    return sum.map((v) => v / count);
  };
  let changed = 0;
  for (let i = 0; i < poster.length; i += 4) {
    if (Math.abs(poster[i] - noon[i]) + Math.abs(poster[i + 1] - noon[i + 1]) + Math.abs(poster[i + 2] - noon[i + 2]) > 24) changed++;
  }
  const noonZenith = band(noon, 0, 0.1);
  const noonHorizon = band(noon, 0.36, 0.44);
  const goldenHorizon = band(poster, 0.36, 0.44);
  const metrics = {
    noonZenithBlue: noonZenith[2] / Math.max(1, noonZenith[0]),
    goldenWarmth: (goldenHorizon[0] - goldenHorizon[2]) - (noonHorizon[0] - noonHorizon[2]),
    changedRatio: changed / (poster.length / 4),
  };
  const problems = [];
  if (metrics.noonZenithBlue < 1.25) problems.push(`noon zenith blue/red ratio ${metrics.noonZenithBlue.toFixed(2)} (need >=1.25)`);
  if (metrics.goldenWarmth < 15) problems.push(`golden-hour horizon warmth ${metrics.goldenWarmth.toFixed(1)} (need >=15 more red-minus-blue than the noon horizon)`);
  if (metrics.changedRatio < 0.5) problems.push(`sun move changed only ${(metrics.changedRatio * 100).toFixed(1)}% of pixels (need >=50%)`);
  if (problems.length) throw new Error(`Atmosphere validation failed (${width}x${height}):\n${problems.map((x) => `- ${x}`).join('\n')}`);
  return metrics;
}

function assertFluidState(stats) {
  if (!stats.finite) throw new Error(`Fluid state contains NaN/Infinity after ${stats.steps} steps.`);
  if (stats.maxSpeed > 2.5001) throw new Error(`Fluid speed ${stats.maxSpeed} exceeds 2.5001 after ${stats.steps} steps.`);
  if (stats.maxDye > 4.0001) throw new Error(`Fluid dye ${stats.maxDye} exceeds 4.0001 after ${stats.steps} steps.`);
  if (stats.steps >= 120 && (stats.averageDye < .01 || stats.averageDye > 2.5)) throw new Error(`Fluid average dye ${stats.averageDye} is outside [.01, 2.5].`);
}

function assertFluidMetrics(pixels, width, height) {
  let background = 0, cyan = 0, magenta = 0, clipped = 0;
  const count = pixels.length / 4;
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
    const bright = Math.max(r, g, b) > 18;
    if (!bright) background++;
    if (b > r * 1.12 && (g > r || b > 80)) cyan++;
    if (r > g * 1.2 && b > g * 1.08 && r > 60) magenta++;
    if (r >= 254 || g >= 254 || b >= 254) clipped++;
  }
  const metrics = { coverage: 1 - background / count, cyan: cyan / count, magenta: magenta / count, clipped: clipped / count };
  const problems = [];
  if (metrics.coverage < .08 || metrics.coverage > .60) problems.push(`coverage ${(metrics.coverage * 100).toFixed(1)}% (need 200–550%)`);
  if (metrics.cyan < .05) problems.push(`cyan ${(metrics.cyan * 100).toFixed(1)}% (need >=5%)`);
  if (metrics.magenta < .02) problems.push(`magenta/coral ${(metrics.magenta * 100).toFixed(1)}% (need >=2%)`);
  if (metrics.clipped > .02) problems.push(`clipped ${(metrics.clipped * 100).toFixed(1)}% (need <=2%)`);
  if (problems.length) throw new Error(`Fluid poster validation failed (${width}x${height}):\n${problems.map((x) => `- ${x}`).join('\n')}`);
  return metrics;
}

function compareBloom(off, bloom, width, height) {
  const count = off.length / 4;
  const coreMask = new Uint8Array(count);
  for (let pixel = 0; pixel < count; pixel++) {
    const i = pixel * 4;
    const y = 0.2126 * off[i] + 0.7152 * off[i + 1] + 0.0722 * off[i + 2];
    if (y >= 185) coreMask[pixel] = 1;
  }
  const haloMask = dilateSparseMask(coreMask, width, height, Math.max(8, Math.round(width / 70)));
  let growth = 0, concentrated = 0;
  for (let pixel = 0; pixel < count; pixel++) {
    const i = pixel * 4;
    const before = 0.2126 * off[i] + 0.7152 * off[i + 1] + 0.0722 * off[i + 2];
    const after = 0.2126 * bloom[i] + 0.7152 * bloom[i + 1] + 0.0722 * bloom[i + 2];
    if (after - before < 3) continue;
    growth++;
    if (haloMask[pixel]) concentrated++;
  }
  return { growthRatio: growth / count, coreConcentration: growth ? concentrated / growth : 0 };
}

function dilateSparseMask(mask, width, height, radius) {
  const dilated = new Uint8Array(mask.length);
  for (let pixel = 0; pixel < mask.length; pixel++) {
    if (!mask[pixel]) continue;
    const x = pixel % width, y = Math.floor(pixel / width);
    for (let oy = -radius; oy <= radius; oy++) for (let ox = -radius; ox <= radius; ox++) {
      if (ox * ox + oy * oy > radius * radius) continue;
      const sx = x + ox, sy = y + oy;
      if (sx >= 0 && sx < width && sy >= 0 && sy < height) dilated[sy * width + sx] = 1;
    }
  }
  return dilated;
}

function assertAaMetrics(modePixels, width, height) {
  for (const mode of aaModeNames.keys()) {
    if (!modePixels.has(mode)) throw new Error(`Anti-aliasing validation did not capture mode ${mode}.`);
  }
  const off = modePixels.get(0);
  const edgeMask = dilatedEdgeMask(off, width, height);
  const msaa = compareAaPair(off, modePixels.get(1), edgeMask);
  const ssaa = compareAaPair(off, modePixels.get(2), edgeMask);
  const fxaa = compareAaPair(off, modePixels.get(3), edgeMask);
  const silhouette = silhouetteDice(off, modePixels.get(2));
  const metrics = { msaa, ssaa, fxaa, silhouette };

  const problems = [];
  if (msaa.diffRatio <= 0.003) problems.push(`Off/MSAA changed only ${(msaa.diffRatio * 100).toFixed(3)}% of pixels (need >0.300%)`);
  if (msaa.edgeConcentration < 0.8) problems.push(`Off/MSAA edge concentration ${(msaa.edgeConcentration * 100).toFixed(1)}% (need >=80%)`);
  if (silhouette < 0.95) problems.push(`Off/SSAA silhouette Dice ${(silhouette * 100).toFixed(2)}% (need >=95%)`);
  if (ssaa.diffRatio <= 0.003) problems.push(`Off/SSAA changed only ${(ssaa.diffRatio * 100).toFixed(3)}% of pixels (need >0.300%)`);
  if (ssaa.edgeConcentration < 0.75) problems.push(`Off/SSAA edge concentration ${(ssaa.edgeConcentration * 100).toFixed(1)}% (need >=75%)`);
  if (fxaa.diffRatio <= 0.003) problems.push(`Off/FXAA changed only ${(fxaa.diffRatio * 100).toFixed(3)}% of pixels (need >0.300%)`);
  if (fxaa.edgeConcentration < 0.7) problems.push(`Off/FXAA edge concentration ${(fxaa.edgeConcentration * 100).toFixed(1)}% (need >=70%)`);
  if (problems.length) throw new Error([
    `Anti-aliasing semantic validation failed (${width}x${height}):`,
    ...problems.map((problem) => `- ${problem}`),
    'Run pnpm thumbs:docker -- --only anti-aliasing and inspect the per-mode captures.',
  ].join('\n'));
  return metrics;
}

function compareAaPair(a, b, edgeMask) {
  let changed = 0;
  let changedOnEdge = 0;
  const count = a.length / 4;
  for (let pixel = 0; pixel < count; pixel++) {
    const i = pixel * 4;
    const delta = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
    if (delta < 8) continue;
    changed++;
    if (edgeMask[pixel]) changedOnEdge++;
  }
  return { diffRatio: changed / count, edgeConcentration: changed ? changedOnEdge / changed : 0 };
}

function dilatedEdgeMask(bytes, width, height) {
  const luma = new Float32Array(width * height);
  for (let pixel = 0; pixel < luma.length; pixel++) {
    const i = pixel * 4;
    luma[pixel] = 0.2126 * bytes[i] + 0.7152 * bytes[i + 1] + 0.0722 * bytes[i + 2];
  }
  const edges = new Uint8Array(luma.length);
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x;
    const delta = Math.max(Math.abs(luma[i] - luma[i - 1]), Math.abs(luma[i] - luma[i + 1]), Math.abs(luma[i] - luma[i - width]), Math.abs(luma[i] - luma[i + width]));
    if (delta >= 20) edges[i] = 1;
  }
  const dilated = new Uint8Array(edges.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    for (let oy = -2; oy <= 2 && !dilated[y * width + x]; oy++) for (let ox = -2; ox <= 2; ox++) {
      const sx = x + ox;
      const sy = y + oy;
      if (sx >= 0 && sx < width && sy >= 0 && sy < height && edges[sy * width + sx]) { dilated[y * width + x] = 1; break; }
    }
  }
  return dilated;
}

function silhouetteDice(a, b) {
  let intersection = 0;
  let total = 0;
  for (let i = 0; i < a.length; i += 4) {
    const aOn = 0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2] >= 64;
    const bOn = 0.2126 * b[i] + 0.7152 * b[i + 1] + 0.0722 * b[i + 2] >= 64;
    if (aOn) total++;
    if (bOn) total++;
    if (aOn && bOn) intersection++;
  }
  return total ? (2 * intersection) / total : 1;
}

function assertFftOceanMetrics(variants, poster, width, height) {
  if (!variants.has('time-delta')) throw new Error('FFT-ocean validation did not capture time-delta.');
  const count = poster.length / 4;
  let dark = 0, litWater = 0, highlights = 0;
  const rowWaterHits = new Uint32Array(height);
  const rowMeans = new Float64Array(height), columnMeans = new Float64Array(width);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    const luma = .2126 * poster[i] + .7152 * poster[i + 1] + .0722 * poster[i + 2];
    if (luma < 18) dark++;
    if (luma >= 18) { litWater++; rowWaterHits[y]++; }
    if (luma > 64) highlights++;
    rowMeans[y] += luma / width; columnMeans[x] += luma / height;
  }
  const spread = (values) => Math.max(...values) - Math.min(...values);
  const difference = (candidate) => {
    let changed = 0;
    for (let i = 0; i < poster.length; i += 4) if (Math.max(Math.abs(poster[i] - candidate[i]), Math.abs(poster[i + 1] - candidate[i + 1]), Math.abs(poster[i + 2] - candidate[i + 2])) > 8) changed++;
    return changed / count;
  };
  const minRowHits = Math.ceil(width * .03);
  let firstWaterRow = height, lastWaterRow = -1;
  for (let y = 0; y < height; y++) if (rowWaterHits[y] >= minRowHits) { firstWaterRow = Math.min(firstWaterRow, y); lastWaterRow = y; }
  const metrics = { darkRatio: dark / count, waterCoverage: lastWaterRow >= firstWaterRow ? (lastWaterRow - firstWaterRow + 1) / height : 0, litParticleRatio: litWater / count, highlightRatio: highlights / count, variance: lumaVariance(poster), horizontalBand: spread(columnMeans), verticalBand: spread(rowMeans), timeDeltaRatio: difference(variants.get('time-delta')) };
  const problems = [];
  if (metrics.darkRatio < .88 || metrics.darkRatio > .96) problems.push(`Dark-water coverage ${(metrics.darkRatio * 100).toFixed(1)}% (need 88–96%)`);
  if (metrics.waterCoverage < .35 || metrics.waterCoverage > .58) problems.push(`Visible ocean coverage ${(metrics.waterCoverage * 100).toFixed(1)}% (need 35–58% vertical span)`);
  if (metrics.highlightRatio < .015 || metrics.highlightRatio > .05) problems.push(`Highlight sparkle ${(metrics.highlightRatio * 100).toFixed(2)}% (need 1.5–5%)`);
  if (metrics.variance < 200 || metrics.variance > 550) problems.push(`Luma variance ${metrics.variance.toFixed(1)} (need 200–550)`);
  if (metrics.horizontalBand < 6 || metrics.verticalBand < 25) problems.push(`Variance bands h=${metrics.horizontalBand.toFixed(1)} v=${metrics.verticalBand.toFixed(1)} (need h>=6, v>=25)`);
  if (metrics.timeDeltaRatio < .1 || metrics.timeDeltaRatio > .3) problems.push(`Time delta ${(metrics.timeDeltaRatio * 100).toFixed(2)}% (need 10–30%)`);
  if (problems.length) throw new Error([`FFT-ocean semantic validation failed (${width}x${height}):`, ...problems.map((x) => `- ${x}`)].join('\n'));
  return metrics;
}

function assertRaymarchedFractalMetrics(variants, poster, width, height) {
  for (const name of ['static-repeat', 'alternate-orbit', 'bloom-off']) {
    if (!variants.has(name)) throw new Error(`Raymarched-fractal validation did not capture ${name}.`);
  }
  const count = poster.length / 4;
  let nearBlack = 0, neutral = 0, highlights = 0;
  for (let i = 0; i < poster.length; i += 4) {
    const r = poster[i], g = poster[i + 1], b = poster[i + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const luma = .2126 * r + .7152 * g + .0722 * b;
    if (max <= 12) nearBlack++;
    if (luma >= 40 && max - min <= 12) neutral++;
    if (luma >= 180) highlights++;
  }
  const difference = (candidate, threshold = 8) => {
    let changed = 0, absolute = 0;
    for (let i = 0; i < poster.length; i += 4) {
      const delta = Math.max(Math.abs(poster[i] - candidate[i]), Math.abs(poster[i + 1] - candidate[i + 1]), Math.abs(poster[i + 2] - candidate[i + 2]));
      if (delta > threshold) changed++;
      absolute += Math.abs(poster[i] - candidate[i]) + Math.abs(poster[i + 1] - candidate[i + 1]) + Math.abs(poster[i + 2] - candidate[i + 2]);
    }
    return { ratio: changed / count, meanChannelDelta: absolute / (count * 3 * 255) };
  };
  const repeat = difference(variants.get('static-repeat'), 0);
  const orbit = difference(variants.get('alternate-orbit'));
  const bloom = compareBloom(variants.get('bloom-off'), poster, width, height);
  const metrics = { nearBlackRatio: nearBlack / count, neutralRatio: neutral / count, highlightRatio: highlights / count, variance: lumaVariance(poster), repeat, orbit, bloom };
  const problems = [];
  if (metrics.nearBlackRatio < .70 || metrics.nearBlackRatio > .96) problems.push(`Near-black coverage ${(metrics.nearBlackRatio * 100).toFixed(1)}% (need 70–96%)`);
  if (metrics.neutralRatio < .04 || metrics.neutralRatio > .32) problems.push(`Neutral geometry ${(metrics.neutralRatio * 100).toFixed(1)}% (need 4–32%)`);
  if (metrics.highlightRatio < .002 || metrics.highlightRatio > .12) problems.push(`Highlights ${(metrics.highlightRatio * 100).toFixed(2)}% (need .2–12%)`);
  if (metrics.variance < 250) problems.push(`Luma variance ${metrics.variance.toFixed(1)} (need >=250)`);
  if (repeat.ratio > .0001 || repeat.meanChannelDelta > .0002) problems.push(`Static repeat changed ${(repeat.ratio * 100).toFixed(4)}%, mean=${repeat.meanChannelDelta.toFixed(6)}`);
  if (orbit.ratio < .05) problems.push(`Alternate orbit changed only ${(orbit.ratio * 100).toFixed(2)}% (need >=5%)`);
  if (bloom.growthRatio < .001 || bloom.growthRatio > .12) problems.push(`Bloom growth ${(bloom.growthRatio * 100).toFixed(3)}% (need .1–12%)`);
  if (bloom.coreConcentration < .65) problems.push(`Bloom concentration ${(bloom.coreConcentration * 100).toFixed(1)}% (need >=65%)`);
  if (problems.length) throw new Error([`Raymarched-fractal semantic validation failed (${width}x${height}):`, ...problems.map((problem) => `- ${problem}`)].join('\n'));
  return metrics;
}

function assertBlackHoleMetrics(variants, poster, width, height) {
  for (const name of ['time-delta', 'pointer-orbit']) {
    if (!variants.has(name)) throw new Error(`Black-hole validation did not capture ${name}.`);
  }
  let dark = 0, highlights = 0;
  const count = poster.length / 4;
  for (let i = 0; i < poster.length; i += 4) {
    const y = 0.2126 * poster[i] + 0.7152 * poster[i + 1] + 0.0722 * poster[i + 2];
    if (y < 22) dark++;
    if (y > 170) highlights++;
  }
  const difference = (candidate) => {
    let changed = 0;
    for (let i = 0; i < poster.length; i += 4) {
      const delta = Math.max(
        Math.abs(poster[i] - candidate[i]),
        Math.abs(poster[i + 1] - candidate[i + 1]),
        Math.abs(poster[i + 2] - candidate[i + 2]),
      );
      if (delta > 8) changed++;
    }
    return changed / count;
  };
  const metrics = {
    darkRatio: dark / count,
    highlightRatio: highlights / count,
    variance: lumaVariance(poster),
    timeDeltaRatio: difference(variants.get('time-delta')),
    pointerOrbitRatio: difference(variants.get('pointer-orbit')),
  };
  const problems = [];
  if (metrics.darkRatio < .88 || metrics.darkRatio > .98) problems.push(`Dark-space coverage ${(metrics.darkRatio * 100).toFixed(1)}% (need 88–98%)`);
  if (metrics.highlightRatio < .02 || metrics.highlightRatio > .07) problems.push(`Bright-disk highlights ${(metrics.highlightRatio * 100).toFixed(3)}% (need 2–7%)`);
  if (metrics.variance < 1500 || metrics.variance > 3200) problems.push(`Luma variance ${metrics.variance.toFixed(2)} (need 1500–3200)`);
  if (metrics.timeDeltaRatio < .01) problems.push(`Time delta changed only ${(metrics.timeDeltaRatio * 100).toFixed(3)}% of pixels (need >=1%)`);
  if (metrics.pointerOrbitRatio < .08) problems.push(`Pointer orbit changed only ${(metrics.pointerOrbitRatio * 100).toFixed(2)}% of pixels (need >=8%)`);
  if (problems.length) throw new Error([
    `Black-hole semantic validation failed (${width}x${height}):`,
    ...problems.map((problem) => `- ${problem}`),
  ].join('\n'));
  return metrics;
}

async function writeVariantPngs(variants, poster, size, kind, dir) {
  await mkdir(dir, { recursive: true });
  await writePng(path.join(dir, `${kind}-poster.png`), poster, size[0], size[1]);
  for (const [name, pixels] of variants) {
    await writePng(path.join(dir, `${kind}-${name}.png`), pixels, size[0], size[1]);
  }
}

async function writeFftOceanIntermediate(kind, raw, size, dir) {
  if (kind !== 'displacement') return;
  await mkdir(dir, { recursive: true });
  if (raw.byteLength === size[0] * size[1] * 4) {
    await writePng(path.join(dir, `${kind}-map.png`), raw, size[0], size[1]);
    return;
  }
  const floats = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  const rgba = new Uint8Array(size[0] * size[1] * 4);
  let maxAbs = 1e-6;
  for (let i = 0; i < floats.length; i += 4) maxAbs = Math.max(maxAbs, Math.abs(floats[i]), Math.abs(floats[i + 1]), Math.abs(floats[i + 2]));
  for (let i = 0, p = 0; i < floats.length; i += 4, p += 4) {
    rgba[p] = Math.max(0, Math.min(255, Math.round(127.5 + floats[i] / maxAbs * 127.5)));
    rgba[p + 1] = Math.max(0, Math.min(255, Math.round(127.5 + floats[i + 1] / maxAbs * 127.5)));
    rgba[p + 2] = Math.max(0, Math.min(255, Math.round(127.5 + floats[i + 2] / maxAbs * 127.5)));
    rgba[p + 3] = 255;
  }
  await mkdir(dir, { recursive: true });
  await writePng(path.join(dir, `${kind}-map.png`), rgba, size[0], size[1]);
}

function formatAaMetrics(metrics) {
  const pair = (name, value) => `${name} diff=${(value.diffRatio * 100).toFixed(3)}% edge=${(value.edgeConcentration * 100).toFixed(1)}%`;
  return `${pair('MSAA', metrics.msaa)}, ${pair('SSAA', metrics.ssaa)}, silhouette=${(metrics.silhouette * 100).toFixed(2)}%, ${pair('FXAA', metrics.fxaa)}`;
}

async function writeAaModePngs(modePixels, size, kind) {
  const dir = process.env.VGPU_AA_MODE_OUTPUT_DIR;
  await mkdir(dir, { recursive: true });
  await Promise.all([...aaModeNames].map(([mode, name]) => writePng(path.join(dir, `${kind}-${name}.png`), modePixels.get(mode), size[0], size[1])));
}

async function loadRenderers(allSlugs, slugs) {
  if (slugs.length === 0) return {};
  if (new Set(allSlugs).size !== allSlugs.length) throw new Error(`Canonical ${collection.noun}s contain duplicates.`);
  for (const slug of allSlugs) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error(`Unsafe canonical ${collection.noun} '${slug}'.`);
  }
  for (const slug of slugs) {
    if (!existsSync(path.join(docsDir, collection.sourceDir, slug, 'render-thumbnail.ts'))) {
      throw new Error(`${collection.sourceDir}/${slug}/render-thumbnail.ts is missing: ${collection.noun} '${slug}' has no preview renderer.`);
    }
  }
  await mkdir(cacheDir, { recursive: true });
  const contents = slugs
    .map((slug, index) => `export { renderThumbnail as renderer_${index} } from '../${collection.sourceDir}/${slug}/render-thumbnail.ts';`)
    .join('\n');
  await import('node:fs/promises').then(({ writeFile }) => writeFile(rendererEntry, `${contents}\n`));
  await build({
    entryPoints: [rendererEntry],
    outfile: rendererBundle,
    bundle: true,
    platform: 'node',
    format: 'esm',
    sourcemap: false,
    // Let Node load cannon-es's CommonJS entry (and its perf_hooks require) normally.
    // Inlining it into this ESM bundle would need a global require shim.
    external: ['pngjs', 'vgpu', 'vgpu/node', 'cannon-es'],
    plugins: docsRendererPlugins(),
    logLevel: 'silent',
  });
  const module = await import(pathToFileURL(rendererBundle).href);
  return slugs.reduce((acc, slug, index) => {
    const renderer = module[`renderer_${index}`];
    if (typeof renderer !== 'function') {
      throw new Error(`Named renderThumbnail export for '${slug}' was not found.`);
    }
    acc[slug] = renderer;
    return acc;
  }, /** @type {Record<string, Function>} */ ({}));
}

/**
 * The collections this script renders. Each says where its items live and where their previews go
 * (under `public/`), how to list them, which sizes an item gets, whether the slug-named checks
 * of the examples apply, and whether `--artifact-dir` also keeps the renders within tolerance.
 */
function collections() {
  return {
    // `examples/<slug>/render-thumbnail.ts` -> `public/examples/<slug>.card.png` and `.hero.png`.
    examples: {
      name: 'examples',
      noun: 'example slug',
      sourceDir: 'examples',
      publicDir: 'examples',
      slugChecks: true,
      writesByDefault: false,
      artifactKeepsMatches: false,
      sizesFor: () => cardAndHeroSizes,
      list: async () => {
        const { examples } = await loadDocsData(`
          import { examplesMetadata } from '../lib/examples-metadata';
          const examples = examplesMetadata.map((meta) => ({ id: meta.slug, meta }));
          export { examples };
        `);
        return examples;
      },
    },
    // `registry/<item>/render-thumbnail.ts` -> `public/registry/<item>.card.png`, and `.hero.png` for a
    // `kind: 'example'`. The items are the folders of `registry/` with a `meta.ts`.
    registry: {
      name: 'registry',
      noun: 'registry item',
      sourceDir: 'registry',
      publicDir: 'registry',
      slugChecks: false,
      writesByDefault: true,
      artifactKeepsMatches: true,
      sizesFor: (item) => (item.meta.kind === 'example' ? cardAndHeroSizes : cardSizes),
      list: async () => {
        const names = readdirSync(path.join(docsDir, 'registry'), { withFileTypes: true })
          .filter((entry) => entry.isDirectory() && existsSync(path.join(docsDir, 'registry', entry.name, 'meta.ts')))
          .map((entry) => entry.name)
          .sort();
        const imports = names.map((name, index) => `import { meta as meta${index} } from '../registry/${name}/meta.ts';`).join('\n');
        const { items } = await loadDocsData(`${imports}\nexport const items = [${names.map((name, index) => `{ id: ${JSON.stringify(name)}, meta: meta${index} }`).join(', ')}];`);
        for (const item of items) {
          if (item.meta.slug !== item.id) throw new Error(`registry/${item.id}/meta.ts has slug '${item.meta.slug}', which must equal the folder name.`);
          if (!['example', 'primitive', 'material'].includes(item.meta.kind)) throw new Error(`registry/${item.id}/meta.ts has kind '${item.meta.kind}', expected 'example', 'primitive' or 'material'.`);
        }
        return items;
      },
    },
  };
}

async function loadDocsData(source) {
  await mkdir(cacheDir, { recursive: true });
  await import('node:fs/promises').then(({ writeFile }) => writeFile(docsDataEntry, source));
  await build({
    entryPoints: [docsDataEntry],
    outfile: docsDataBundle,
    bundle: true,
    platform: 'node',
    format: 'esm',
    sourcemap: false,
    plugins: [{
      name: 'ignore-server-only-marker',
      setup(builder) {
        builder.onResolve({ filter: /^server-only$/ }, () => ({ path: 'server-only', namespace: 'empty' }));
        builder.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: 'export {};' }));
      },
    }],
    loader: { '.wgsl': 'text' },
    logLevel: 'silent',
  });
  return import(pathToFileURL(docsDataBundle).href);
}

function parseArgs(argv) {
  const parsed = { collection: 'examples', update: false, check: false, only: undefined, fluidDrag: false, fluidSoak: false, proofDir: undefined, previewDir: undefined, artifactDir: undefined };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') continue;
    else if (arg === '--update') parsed.update = true;
    else if (arg === '--check') parsed.check = true;
    else if (arg === '--only') parsed.only = argv[++i];
    // Which set of items to render: `examples` (the default) or the shader `registry`.
    else if (arg === '--collection') parsed.collection = argv[++i];
    else if (arg === '--fluid-drag') parsed.fluidDrag = true;
    else if (arg === '--fluid-soak') parsed.fluidSoak = true;
    else if (arg === '--proof-dir') parsed.proofDir = argv[++i];
    // Full-size card/hero renders written outside public/examples, for judging a thumbnail locally.
    else if (arg === '--preview-dir') parsed.previewDir = argv[++i];
    else if (arg === '--artifact-dir') parsed.artifactDir = path.resolve(argv[++i]);
    else throw new Error(`Unknown argument '${arg}'.`);
  }
  if (!['examples', 'registry'].includes(parsed.collection)) throw new Error(`Unknown collection '${parsed.collection}': use 'examples' or 'registry'.`);
  if (parsed.collection === 'registry' && (parsed.fluidDrag || parsed.fluidSoak)) throw new Error('--fluid-drag and --fluid-soak are only for the examples collection.');
  if (parsed.proofDir && parsed.artifactDir) throw new Error('--artifact-dir is only valid for baseline comparison.');
  if (parsed.proofDir && (parsed.update || parsed.check)) throw new Error('--proof-dir cannot be combined with --update/--check.');
  if (parsed.previewDir && (parsed.proofDir || parsed.update || parsed.check || parsed.artifactDir)) throw new Error('--preview-dir cannot be combined with --proof-dir, --update, --check or --artifact-dir.');
  if (parsed.update && parsed.check) throw new Error('Use either --update or --check, not both.');
  return parsed;
}
