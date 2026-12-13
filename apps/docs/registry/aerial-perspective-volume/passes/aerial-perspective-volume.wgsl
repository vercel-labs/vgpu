// The volume pass (compute): one thread per screen column (i, j) marches its ray from the observer
// through the D slices, one midpoint step per slice segment, cut where the air ends, and writes the
// running inscatter and transmittance at each slice. Dispatch (ceil(W / 8), ceil(H / 8), 1).
import {
  AerialPerspectiveVolume,
  AerialPerspectiveVolumeMarch,
  aerialPerspectiveVolumeAirEnd,
  aerialPerspectiveVolumeDistance,
  aerialPerspectiveVolumeRay,
  aerialPerspectiveVolumeStep,
} from "../aerial-perspective-volume.wgsl";
import { SkyViewLut } from "../../sky-view-lut/sky-view-lut.wgsl";

@group(0) @binding(0) var<uniform> sky: SkyViewLut;
@group(0) @binding(1) var<uniform> volume: AerialPerspectiveVolume;
@group(0) @binding(2) var transmittanceTable: texture_2d<f32>;
@group(0) @binding(3) var multiScatterTable: texture_2d<f32>;
@group(0) @binding(4) var samp: sampler;
@group(0) @binding(5) var inscatterVolume: texture_storage_3d<rgba16float, write>;
@group(0) @binding(6) var transmittanceVolume: texture_storage_3d<rgba16float, write>;

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec3u(volume.size);
  if (id.x >= size.x || id.y >= size.y) {
    return;
  }
  let uv = (vec2f(id.xy) + 0.5) / volume.size.xy;
  let direction = aerialPerspectiveVolumeRay(volume, uv);
  let airEnd = aerialPerspectiveVolumeAirEnd(sky, direction);
  var march = AerialPerspectiveVolumeMarch(vec3f(0.0), vec3f(1.0));
  var previous = 0.0;
  for (var k = 0u; k < size.z; k++) {
    let end = 0.001 * aerialPerspectiveVolumeDistance(volume, (f32(k) + 0.5) / volume.size.z);
    let t1 = min(end, airEnd);
    march = aerialPerspectiveVolumeStep(sky, transmittanceTable, multiScatterTable, samp, direction, min(previous, t1), t1, march);
    previous = end;
    let texel = vec3u(id.xy, k);
    textureStore(inscatterVolume, texel, vec4f(march.inscatter, 1.0));
    textureStore(transmittanceVolume, texel, vec4f(march.transmittance, 1.0));
  }
}
