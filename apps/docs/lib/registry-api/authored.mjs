/**
 * Authored registry publication data, keyed by qualified ID (`kind:slug`).
 *
 * `scripts/generate-registry-api.mjs` checks every entry against the source it describes and fails
 * when one goes stale, so nothing here can outlive the code it talks about. An item with no entry
 * publishes empty `aliases`, `inputs` and `integration`: unknown stays unknown.
 */

/**
 * Search aliases, what the host renderer must supply, and the ordered integration steps.
 *
 * `names` are identifiers the text mentions: each must be an export the generator derives from the
 * item's source. `callSites` name a published file of another item and a literal it must contain.
 */
export const authoredItems = {
  'primitive:jump-flood': {
    aliases: ['distance field', 'signed distance transform', 'mask distance', 'jump flooding', 'JFA'],
  },
  'primitive:random-walk-subsurface': {
    aliases: ['subsurface scattering', 'SSS', 'translucency', 'skin', 'wax', 'volumetric scattering'],
  },
  'primitive:baked-subsurface': {
    aliases: ['subsurface scattering', 'real-time SSS', 'translucent material', 'jade', 'marble', 'precomputed light transport'],
  },
  'primitive:thin-film-iridescence': {
    aliases: ['iridescent', 'thin film interference', 'oil slick', 'soap bubble'],
  },
  'primitive:filtered-stripe-mask': {
    aliases: ['topographic contour lines', 'isolines', 'antialiased stripes'],
  },
  'primitive:stepped-gradient': {
    aliases: ['posterize', 'posterization', 'color quantization', 'banded gradient'],
  },
  'primitive:flow-xdog-lines': {
    aliases: ['ink outlines', 'edge detection', 'two tone image filter', 'posterize'],
  },
  'primitive:anisotropic-kuwahara': {
    aliases: ['edge preserving filter', 'painterly smoothing', 'simplify image'],
  },
  'primitive:refit-bvh': {
    aliases: ['dynamic BVH', 'bounding volume hierarchy for moving objects', 'ray trace moving boxes', 'rigid body shadows'],
  },
  'example:torchlit-castle': {
    aliases: ['rigid body physics', 'destruction', 'demolition', 'WebAssembly threads', 'ray traced torches'],
  },
  'primitive:jacobian-foam': {
    aliases: ['whitecaps', 'whitecap', 'breaking waves', 'sea foam'],
    inputs: [
      'displacement: a repeating displacement texture from your own ocean (fft-ocean produces one, any other works)',
      'patchSize: the metres that texture covers before it repeats',
      'scale: [-choppy, height, -choppy], the signs your ocean applies to the displacement',
      'deltaSeconds: the real seconds since the previous encode',
    ],
    integration: [
      'Create it once: await createJacobianFoam(gpu, { displacement, patchSize, scale }).',
      'Every frame call foam.encode(frame, deltaSeconds) after the displacement is written and before the water is drawn.',
      'Read foam.texture again after every encode (it alternates between two maps) and bind it with foam.sampler.',
      'In the water shader call jacobianFoamSample at the rest position, not the displaced one, then jacobianFoamLace with a uniform from jacobianFoamLaceUniform().',
      'Call foam.reset() after changing displacement, patchSize or scale, or after a jump in time.',
      'A real call site: example:realistic-ocean, realistic-ocean.ts, at foam.encode.',
    ],
    names: ['createJacobianFoam', 'jacobianFoamLaceUniform', 'jacobianFoamSample', 'jacobianFoamLace'],
    callSites: [{ id: 'example:realistic-ocean', path: 'realistic-ocean.ts', match: 'foam.encode' }],
  },
};

/**
 * Files the checker counts as installed that no primary file (`wgsl`, `passes`, `typescript`)
 * imports. Each one is reviewed here: `include` ships it as a root of the import graph, `exclude`
 * leaves it out and says why. An unreviewed file of this kind makes its item inspect-only.
 */
export const reviewedFiles = {
  'example:torchlit-castle': {
    // The page starts these: the workers' URLs are not imports. The engine comes with its source.
    include: ['simulation.ts', 'quality.ts', 'physics/physics.worker.ts', 'physics/helper.worker.ts', 'physics/arrange.worker.ts', 'physics/engine.hex', 'physics/build.mjs'],
  },
  'primitive:gerstner-waves': {
    exclude: { 'parity.wgsl': 'entry shader of the GPU parity test, a probe' },
  },
  'primitive:loop-blinn-curves': {
    include: ['fill.ts'],
  },
  'primitive:mis-path-tracer': {
    include: ['materials.ts'],
  },
  'primitive:msdf-text': {
    include: ['atlas-texture.ts', 'atlas.json'],
  },
  'example:translucent-statues': {
    include: ['looks.ts', 'model.ts'],
  },
};
