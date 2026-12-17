// Notice: keep this block with the file. The Earth defaults below (radii, scale heights, scattering,
// absorption and extinction coefficients, asymmetry and ground albedo) and the sizes of the transmittance
// and irradiance tables follow the 2017 implementation of Eric Bruneton,
// https://github.com/ebruneton/precomputed_atmospheric_scattering (atmosphere/demo/demo.cc and
// atmosphere/constants.h), BSD-3-Clause:
//
// Copyright (c) 2017 Eric Bruneton
// All rights reserved.
//
// Redistribution and use in source and binary forms, with or without modification, are permitted
// provided that the following conditions are met:
//
// 1. Redistributions of source code must retain the above copyright notice, this list of conditions
//    and the following disclaimer.
// 2. Redistributions in binary form must reproduce the above copyright notice, this list of
//    conditions and the following disclaimer in the documentation and/or other materials provided
//    with the distribution.
// 3. Neither the name of the copyright holder nor the names of its contributors may be used to
//    endorse or promote products derived from this software without specific prior written
//    permission.
//
// THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR
// IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND
// FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR
// CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
// DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
// DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER
// IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT
// OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

import { effect, sampler, target, type Effect, type Frame, type Gpu, type Target } from 'vgpu';
import transmissionShader from './passes/transmission.wgsl';
import singleShader from './passes/single.wgsl';
import densityShader from './passes/density.wgsl';
import integrateShader from './passes/integrate.wgsl';
import irradianceShader from './passes/irradiance.wgsl';
import zeroShader from './passes/zero.wgsl';

type RGB = readonly [number, number, number];
type Quad = [number, number, number, number];
export interface BrunetonOptions {
  /** Lengths in kilometres, coefficients in inverse kilometres. */
  radius: number;
  height: number;
  rayleighHeight: number;
  mieHeight: number;
  rayleigh: RGB;
  ozone: RGB;
  mie: number;
  mieExtinction: number;
  g: number;
  albedo: number;
  orders: number;
}
export type BrunetonUniform = { ray: Quad; ozone: Quad; medium: Quad; phase: Quad };
export interface BrunetonAtmosphere {
  readonly uniform: BrunetonUniform;
  readonly transmittance: Target;
  readonly irradiance: Target;
  readonly molecular: Target;
  readonly aerosol: Target;
  readonly multiple: Target;
  readonly sampler: GPUSampler;
  encode(frame: Frame): void;
  dispose(): void;
}
// CPU allocation twins of BRUNETON_TILE and BRUNETON_GRID. The probe checks
// the shader dimensions against the allocated textures, including the two 2D tables.
const tile = [32, 80] as const;
const grid = [8, 24] as const;
const earth: BrunetonOptions = {
  radius: 6360,
  height: 60,
  rayleighHeight: 8,
  mieHeight: 1.2,
  rayleigh: [0.005802, 0.013558, 0.0331],
  ozone: [0.00065, 0.001881, 0.000085],
  mie: 0.003996,
  mieExtinction: 0.00444,
  g: 0.8,
  albedo: 0.1,
  orders: 4,
};
function validate(o: BrunetonOptions): BrunetonUniform {
  for (const [name, value] of Object.entries(o)) {
    const fail = () => {
      throw new RangeError(`Bruneton: invalid ${name}`);
    };
    if (!Object.hasOwn(earth, name)) fail();
    if (name === 'rayleigh' || name === 'ozone') {
      if (
        !Array.isArray(value) ||
        value.length !== 3 ||
        ![...value].every((v) => Number.isFinite(v) && v >= 0 && v <= 1e3)
      )
        fail();
    } else if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      Math.abs(value) > 1e6 ||
      (name !== 'g' && value < 0)
    )
      fail();
  }
  for (const key of ['radius', 'height', 'rayleighHeight', 'mieHeight'] as const)
    if (o[key] < 0.001) throw new RangeError(`Bruneton: invalid ${key}`);
  if (o.height < o.radius * 1e-5) throw new RangeError('Bruneton: height too small for radius');
  if (o.mieExtinction < o.mie) throw new RangeError('Bruneton: mieExtinction below mie');
  if (Math.abs(o.g) > 0.95) throw new RangeError('Bruneton: invalid g');
  if (o.albedo > 1) throw new RangeError('Bruneton: invalid albedo');
  if (!Number.isInteger(o.orders) || o.orders < 1 || o.orders > 4) throw new RangeError('Bruneton: invalid orders');
  return {
    ray: [...o.rayleigh, o.radius],
    ozone: [...o.ozone, o.height],
    medium: [o.rayleighHeight, o.mieHeight, o.mie, o.mieExtinction],
    phase: [o.g, o.albedo, 0, 0],
  };
}

/** Precompile the whole bake. The caller decides which frame pays for it. */
export async function createBrunetonAtmosphere(
  gpu: Gpu,
  options: Partial<BrunetonOptions> = {},
): Promise<BrunetonAtmosphere> {
  const o = { ...earth, ...options };
  const air = validate(o);
  const samp = sampler(gpu, {
    minFilter: 'linear',
    magFilter: 'linear',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
  });
  const owned: Target[] = [];
  const passes: [Target, Effect][] = [];
  let disposed = false;
  function allocate(label: string, size: [number, number] = [tile[0] * grid[0], tile[1] * grid[1]]) {
    const out = target(gpu, { size, format: 'rgba16float', label: `bruneton-${label}` });
    owned.push(out);
    return out;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const [, pass] of passes) pass.dispose();
    for (const out of owned) for (const color of out.colors) color.destroy();
  }
  try {
    const transmittance = allocate('transmittance', [256, 64]);
    const molecular = allocate('molecular'),
      aerosol = allocate('aerosol');
    let multiple = allocate('multiple');
    const irradiance = allocate('irradiance', [64, 16]);
    const base = { air, transmittance, samp };
    passes.push([transmittance, effect(gpu, transmissionShader, { set: { air } })]);
    passes.push([molecular, effect(gpu, singleShader, { set: { ...base, particle: 0 } })]);
    passes.push([aerosol, effect(gpu, singleShader, { set: { ...base, particle: 1 } })]);
    passes.push([multiple, effect(gpu, zeroShader)]);
    passes.push([irradiance, effect(gpu, zeroShader)]);
    const sky = () => ({ air, molecular, aerosol, multiple, samp });
    if (o.orders > 1) {
      let next = allocate('alternate');
      const density = allocate('density');
      for (let n = 2; n <= o.orders; n++) {
        // Fixed point iteration: single + scattering(previous total). The ground
        // uses the irradiance one order behind the incoming sky, starting black.
        passes.push([density, effect(gpu, densityShader, { set: { ...sky(), transmittance, irradiance } })]);
        passes.push([irradiance, effect(gpu, irradianceShader, { set: sky() })]);
        passes.push([next, effect(gpu, integrateShader, { set: { air, density, samp } })]);
        [multiple, next] = [next, multiple];
      }
    }
    passes.push([irradiance, effect(gpu, irradianceShader, { set: sky() })]);
    await Promise.all(passes.map(([out, pass]) => pass.compile(out)));
    return {
      uniform: air,
      sampler: samp,
      molecular,
      aerosol,
      transmittance,
      irradiance,
      multiple,
      dispose,
      encode(frame) {
        if (disposed) throw new Error('Bruneton: encode after dispose');
        for (const [out, pass] of passes) frame.pass(out, pass);
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
