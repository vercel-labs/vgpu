import { effect, target, texture, type Frame, type Gpu, type Target, type Surface } from 'vgpu';
import detect from './passes/edges.wgsl';
import estimate from './passes/weights.wgsl';
import blend from './passes/blend.wgsl';
import { subpixelMorphologicalArea, subpixelMorphologicalSearch } from './tables';

type Size = readonly [number,number];
const formats = ['rgba8unorm','bgra8unorm','rgba16float'];

/** Bind area and search directly to a custom weights pass. */
export function createSubpixelMorphologicalTables(gpu: Gpu) {
  const release: (() => void)[] = [];
  function dispose() {
    while (release.length) release.pop()!();
  }
  function table(size: Size, format: 'r8unorm' | 'rg8unorm', encoded: string) {
    const tex = texture(gpu, { kind:'2d', size, format, usage:['texture_binding','copy_dst'] });
    release.push(() => tex.destroy());
    const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
    gpu.gpu.queue.writeTexture({ texture: tex.gpu }, bytes, { bytesPerRow: bytes.length / size[1] }, [size[0],size[1],1]);
    return tex;
  }
  try {
    const area = table([160,560],'rg8unorm',subpixelMorphologicalArea);
    const search = table([64,16],'r8unorm',subpixelMorphologicalSearch);
    return { area, search, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}

export function createSubpixelMorphologicalAa(gpu: Gpu, options: { size: Size }) {
  const release: (() => void)[] = [];
  function dispose() {
    while (release.length) release.pop()!();
  }
  function allocate(size: Size) {
    if (size?.length !== 2 || !size.every(v => Number.isInteger(v) && v > 0 && v <= gpu.device.limits.maxTextureDimension2D)) {
      throw RangeError('Invalid size');
    }
    const edges = target(gpu,{ size, format:'rgba8unorm' });
    try {
      const weights = target(gpu,{ size, format:'rgba8unorm' });
      return { edges, weights, destroy() {
        edges.color.destroy();
        weights.color.destroy();
      } };
    } catch (error) {
      edges.color.destroy();
      throw error;
    }
  }
  function live() {
    if (!release.length) throw Error('subpixel-morphological-aa disposed');
  }
  try {
    let pair = allocate(options.size);
    release.push(() => pair.destroy());
    const { area, search, dispose: freeTables } = createSubpixelMorphologicalTables(gpu);
    release.push(freeTables);
    const first = effect(gpu,detect);
    release.push(() => first.dispose());
    const second = effect(gpu,estimate,{ set:{ area, search } });
    release.push(() => second.dispose());
    const third = effect(gpu,blend);
    release.push(() => third.dispose());
    const matches = (size: Size) => size?.length === 2 && size[0] === pair.edges.size[0] && size[1] === pair.edges.size[1];
    return {
      encode(frame: Frame,input: Target,output: Target | Surface) {
        live();
        if (!formats.includes(input?.format) || !matches(input.size)) throw Error('input format or size');
        if (input === output || !formats.includes(output?.format) || !matches(output.size)) throw Error('output alias, format or size');
        const { edges, weights } = pair;
        first.set({ src:input });
        second.set({ edges });
        third.set({ src:input, weights });
        frame.pass(edges,first);
        frame.pass(weights,second);
        frame.pass(output,third);
      },
      resize(size: Size) {
        live();
        if (matches(size)) return;
        const old = pair;
        pair = allocate(size);
        old.destroy();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
