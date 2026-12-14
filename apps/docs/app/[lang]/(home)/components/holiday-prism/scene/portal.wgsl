// The prism's front glass as a portal into the winter scene.
//
// This is the hero's own front glass shader (`prism-background`'s `glass.wgsl`)
// with one change: where that shader looks up what is behind the prism on
// screen, this one looks up the finished winter picture. The refracted ray is
// followed to the prism's back plane, so the picture bends and shifts with the
// glass, and the reflection, Fresnel and highlight are untouched. With
// nothing behind the glass to resolve first, the stage needs no backdrop target
// and no back-face pass.

import { srgbToLinear3 } from "@vgpu/wgsl-std/color";

import {
  Glass,
  dielectricFresnel,
  glassEnvironment,
  glassEnvironmentLod,
} from "../../prism-background/pipelines/shared/glass/glass-common.wgsl";

@group(0) @binding(0) var<uniform> params: Glass;
@group(0) @binding(1) var picture: texture_2d<f32>;
@group(0) @binding(2) var pictureSampler: sampler;
@group(0) @binding(3) var studioEnvironment: texture_2d<f32>;
@group(0) @binding(4) var debugEnvironment: texture_2d<f32>;
@group(0) @binding(5) var environmentSampler: sampler;

struct Portal {
  // The prism's triangle in world units: apex, bottom left, bottom right.
  prismA: vec2f,
  prismB: vec2f,
  prismC: vec2f,
  // Where those three corners fall in the winter picture, in UV.
  pictureA: vec2f,
  pictureB: vec2f,
  pictureC: vec2f,
}

@group(0) @binding(6) var<uniform> portal: Portal;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) worldPosition: vec3f,
  @location(1) worldNormal: vec3f,
};

/** The mesh is built in world coordinates, so there is no model matrix to apply. */
@vertex
fn vs_main(@location(0) position: vec3f, @location(1) normal: vec3f) -> VertexOut {
  var out: VertexOut;
  out.position = params.viewProjection * vec4f(position, 1.0);
  out.worldPosition = position;
  out.worldNormal = normal;
  return out;
}

/**
 * How far past the prism's depth a refracted ray may run before it is stopped.
 * Without a limit, rays that enter near an edge at a shallow angle slide a long
 * way sideways and smear the picture into streaks.
 */
const MAX_REACH: f32 = 1.5;

/**
 * The front face is treated as a shallow dome: level at the centre and leaning
 * more and more toward its three edges, like a lens. `RIM_WIDTH` is how far in
 * from an edge the lean starts, in scene units; `RIM_TILT` is how far the
 * surface leans at the edge itself. This is what bends and magnifies the
 * picture. The lean has to build slowly: a narrow, steep rim bends rays past
 * one another and the picture folds back on itself like a mirror.
 */
const RIM_WIDTH: f32 = 0.06;
const RIM_TILT: f32 = 0.08;

/** The surface normal the glass refracts with: the mesh's, plus the pillow. */
fn pillowedNormal(position: vec3f, normal: vec3f) -> vec3f {
  var lean = vec2f(0.0);
  for (var index = 0u; index < 3u; index = index + 1u) {
    let plane = params.prismPlanes[index];
    let inward = plane.w - dot(plane.xy, position.xy);
    let roll = 1.0 - smoothstep(0.0, RIM_WIDTH, inward);
    lean += plane.xy * roll * roll;
  }
  return normalize(normal + vec3f(lean * RIM_TILT, 0.0));
}

/**
 * Where a ray inside the glass meets the plane the picture sits on, an
 * unbounded plane parallel to the prism's back face. The hero's glass follows the
 * ray to whichever face it leaves through; here every ray lands on the one
 * plane, so the picture shifts and bends evenly instead of tearing at the sides.
 */
fn pictureHit(entryPosition: vec3f, incident: vec3f, normal: vec3f) -> vec2f {
  let ratio = 1.0 / params.ior;
  let direction = normalize(
    refract(incident, pillowedNormal(entryPosition, normal), ratio),
  );
  let thickness = params.frontZ - params.backZ;
  let depth = max(entryPosition.z - params.backZ, 0.0);
  let fall = max(-direction.z, 0.00001);
  let reach = min(depth / fall, thickness * MAX_REACH);
  return entryPosition.xy + direction.xy * reach;
}

fn sampleEnvironment(direction: vec3f) -> vec3f {
  return glassEnvironment(
    direction,
    params,
    studioEnvironment,
    debugEnvironment,
    environmentSampler,
    glassEnvironmentLod(direction, params),
  );
}

fn cross2(a: vec2f, b: vec2f) -> f32 {
  return a.x * b.y - a.y * b.x;
}

// The presentation pass tone maps everything with ACES. The picture is already
// graded, so it goes in as the light that ACES will turn back into it.
fn beforeAces(display: vec3f) -> vec3f {
  let y = clamp(display, vec3f(0.0), vec3f(0.995));
  let a = 2.43 * y - 2.51;
  let b = 0.59 * y - 0.03;
  let c = 0.14 * y;
  return (-b - sqrt(max(b * b - 4.0 * a * c, vec3f(0.0)))) / (2.0 * a);
}

/** The winter picture as seen at a point inside the prism's cross-section. */
fn samplePicture(point: vec2f) -> vec3f {
  let area = cross2(portal.prismB - portal.prismA, portal.prismC - portal.prismA);
  let weightB = cross2(point - portal.prismA, portal.prismC - portal.prismA) / area;
  let weightC = cross2(portal.prismB - portal.prismA, point - portal.prismA) / area;
  let weightA = 1.0 - weightB - weightC;
  let uv = portal.pictureA * weightA + portal.pictureB * weightB + portal.pictureC * weightC;
  let resolution = max(vec2f(textureDimensions(picture)), vec2f(1.0));
  let halfTexel = 0.5 / resolution;
  let safeUv = clamp(uv, halfTexel, vec2f(1.0) - halfTexel);
  let display = textureSampleLevel(picture, pictureSampler, safeUv, 0.0).rgb;
  return beforeAces(srgbToLinear3(display));
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4f {
  let normal = normalize(in.worldNormal);
  let view = normalize(params.cameraPosition - in.worldPosition);
  let incident = -view;
  let facing = clamp(dot(view, normal), 0.0, 1.0);
  let reflectedEnvironment = sampleEnvironment(reflect(incident, normal));
  let fresnel = dielectricFresnel(params.fresnelF0, facing);
  let transmitted = samplePicture(pictureHit(in.worldPosition, incident, normal));
  let reflected = reflectedEnvironment * params.reflectionStrength;
  let grazingWeight = pow(1.0 - facing, 1.5);

  // Bright studio panels need a visible footprint even on a low-IOR frontal
  // face. Reuse the environment sample to isolate them; the darker room stays
  // governed by physical Fresnel.
  let environmentLuminance = dot(reflectedEnvironment, vec3f(0.2126, 0.7152, 0.0722));
  let studioPanelMask = smoothstep(0.5, 0.82, environmentLuminance);
  let physicalGlass = transmitted * (1.0 - fresnel) + reflected * fresnel;

  // An energy-conserving mix alone can make a white panel disappear when the
  // transmitted scene is also bright. Add the isolated panel in linear HDR so
  // its radiance survives until the final ACES pass, without another environment
  // sample or making the whole shell opaque.
  let studioPanelStrength = studioPanelMask
    * clamp(params.reflectionStrength * 0.4, 0.0, 0.7)
    * (0.65 + 0.35 * grazingWeight);
  let studioPanelHighlight = max(reflected * studioPanelStrength, vec3f(0.0));
  let finalGlass = max(physicalGlass, vec3f(0.0)) + studioPanelHighlight;
  return vec4f(finalGlass, 1.0);
}
