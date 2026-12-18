import { octEncode } from '../../octahedral-encoding/octahedral-encoding';
import { pcgHashCpu } from '../../pcg-hash/pcg-hash';

type Point = [number, number, number];
type Corner = [number, number];

// All outcrops share a dipping bed. A second family of oblique vertical joints cuts
// it into polygonal cores. Successive courses recess differently on each face.
export function coastGeology() {
  let seed = 783;
  const random = () => pcgHashCpu(seed++) / 4294967296;
  const vertices: number[] = [];
  function normal(a: Point, b: Point, c: Point): Point {
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
    const i = c[0] - a[0], j = c[1] - a[1], k = c[2] - a[2];
    const nx = y * k - z * j, ny = z * i - x * k, nz = x * j - y * i;
    const length = Math.hypot(nx, ny, nz);
    if (length < 1e-9) return [0,1,0];
    return [nx / length, ny / length, nz / length];
  }
  function emit(a: Point, b: Point, c: Point, stain: number, ao: number, plane: Point) {
    const n = normal(a,b,c);
    const [u, v] = octEncode([0.74 * plane[0] + 0.26 * n[0], 0.74 * plane[1] + 0.26 * n[1], 0.74 * plane[2] + 0.26 * n[2]]);
    for (const p of [a, b, c]) vertices.push(...p, stain, u, v, ao, 0);
  }

  // Split each face before cutting it: every occurrence of an edge receives the
  // same midpoint and displacement, including the seam between two courses.
  function fracture(p: Point): Point {
    const scale = 0.43 - p[2] * 0.046;
    const x = p[0] / scale;
    const y = p[1] / scale;
    const z = 7 * Math.log(scale);
    const a = 0.68 * Math.sin(4.2 * x + 1.3 * y + z) + 0.32 * Math.cos(11.4 * z - 6.3 * y + 7.5 * x);
    const b = Math.abs(Math.sin(3.8 * (z + 0.38 * x) - 0.37 * y + 0.36 * a));
    const chip = 0.021 * Math.sin(31.2 * x - 25.3 * y + 27.53 * z);
    const joint = Math.max(0, 1 - b * 4.6);
    return [p[0] + scale * (0.11 * a + 0.12 * joint + chip),
      p[1] + scale * (0.023 * a + 0.061 * b - 0.092 * joint + 0.49 * chip),
      p[2] + scale * (0.070 * a - 0.12 * joint - 0.44 * chip)];
  }
  function middle(a: Point, b: Point): Point {
    return [(a[0]+b[0])/2, (a[1]+b[1])/2, (a[2]+b[2])/2];
  }
  function split(a: Point, b: Point, c: Point, stain: number, ao: number, steps: number, plane = normal(a,b,c)) {
    if (!steps) return emit(fracture(a), fracture(b), fracture(c), stain, ao, plane);
    const ab = middle(a,b), bc = middle(b,c), ac = middle(a,c);
    split(a, ab, ac, stain, ao, steps - 1, plane);
    split(b, bc, ab, stain, ao, steps - 1, plane);
    split(c, ac, bc, stain, ao, steps - 1, plane);
    split(ab, bc, ac, stain, ao, steps - 1, plane);
  }

  function block(x: number, z: number, top: number, rx: number, rz: number, angle: number, courses: number, base = -2) {
    const detail = courses === 1 ? 0 : z < -100 ? 1 : z < -50 ? 2 : 3;
    function triangle(a: Point, b: Point, c: Point, stain: number, ao: number) {
      split(a, b, c, stain, ao, detail);
    }
    const c = Math.cos(angle), s = Math.sin(angle);
    const cut = () => 0.08 + random() * 0.76;
    const corners: Corner[] = [
      [-1 + cut(), -1], [1 - cut(), -1], [1, -1 + cut()], [1, 1 - cut()],
      [1 - cut(), 1], [-1 + cut(), 1], [-1, 1 - cut()], [-1, -1 + cut()],
    ];
    const outline = corners.map(([a, b]) => {
      const u = a * rx * (0.87 + 0.22 * random());
      const v = b * rz * (0.87 + 0.22 * random());
      return [u * c - v * s, u * s + v * c] as Corner;
    });
    const slope = (random() - 0.5) * (courses === 1 ? 1.05 : z < -12 ? 0.64 : 0.18);
    const lean = (random() - 0.57) * 0.38;
    const stain = 0.65 + random() * 0.65;
    const thickness = (top - base) / courses;
    const chip = Math.min(rx, rz, thickness);
    function ring(y: number, scale: number): Point[] {
      return outline.map(([u, v]) => {
        const r = scale + (random() - 0.5) * 0.075;
        return [x + r * u + lean * (y - top), y + (slope - 0.18) * u + 0.16 * v + (random() - 0.5) * 0.12 * chip,
          z + r * v - 0.09 * (y - top)];
      });
    }
    function band(lower: Point[], upper: Point[], occlusion: number) {
      for (let i = 0; i < lower.length; i++) {
        const j = (i + 1) % lower.length;
        triangle(lower[i]!, upper[i]!, lower[j]!, stain, occlusion);
        triangle(upper[i]!, upper[j]!, lower[j]!, stain, occlusion);
      }
    }
    let edge = ring(base, 1.16);
    for (let course = 0; course < courses; course++) {
      const y = course === courses - 1 ? top : base + (course + 1 + 0.24 * Math.sin(2.24 * course + x)) * thickness;
      const extent = 1.08 - 0.15 * course / courses + 0.12 * (random() - 0.5);
      const wall = ring(y - 0.085 * chip, extent);
      band(edge, wall, 0.92);
      const lip = ring(y, extent + 0.0158 - 0.09 * random());
      band(wall, lip, 1);
      edge = lip;
      if (course + 1 < courses) {
        edge = ring(y + 0.035 * chip, extent + 0.015);
        band(lip, edge, 0.33);
      }
    }
    for (let i = 0; i < edge.length; i++) {
      triangle([x, top + 0.035 * chip, z], edge[(i + 1) % edge.length]!, edge[i]!, stain, 1);
    }
  }

  // Headland, broken sea stacks, then the shelf nearest the observer.
  for (let i = 0; i < 39; i++) {
    const x = -155 + i * 3.05;
    const h = 12 - x * 0.068 + 4.6 * Math.sin(0.086 * x) + random() * 5.8;
    block(x, -144 + 15 * Math.sin(0.08 * x), h, 4 + random() * 4, 10, 0.28, 6);
    block(x, -113 + 8 * Math.sin(0.22 * x), h * 0.51, 4.3, 7.4, 0.3, 4);
  }
  block(-31, -95, 12, 4.3, 5.5, 0.38, 5);
  block(-26, -93, 8.7, 2.7, 3, 0.45, 4);
  block(-20.7, -91, 5.3, 2.4, 2.7, 0.39, 3);
  block(-23, -41, 2.4, 4, 4, 0.29, 4);
  block(-17, -38, 2, 3.4, 3.5, 0.41, 3);
  block(20, -31, 0.94, 2, 3, -0.1, 3);
  block(6.4, -18, 1.34, 1.17, 1.3, 0.32, 3);
  block(4.3, -17.2, 0.81, 0.91, 1.25, 0.17, 2);
  block(-4.7, -7.3, 1.85, 1.75, 1.2, 0.28, 4);
  block(-2.9, -4.3, 2.67, 1.62, 1.15, 0.38, 5);
  block(-0.9, -3.3, 2.39, 1.3, 1.3, 0.45, 4);
  block(3.9, -6.8, 1.36, 1.65, 1.32, -0.29, 4);
  block(2.8, -4.1, 2.46, 1.5, 1.05, -0.22, 3);
  block(1.7, -2.8, 2.57, 1.45, 1, 0.24, 5);
  block(-2.25, -5.02, 2.57, 0.72, 0.53, -0.41, 2);
  block(-1.33, -4.71, 2.32, 0.54, 0.39, -0.32, 2);
  block(1.81, -5.06, 2.19, 0.43, 0.76, 0.24, 3);
  // Talus: fractured slabs slump outward, small fragments lodge in the gaps.
  for (const [x,z,radius,peak] of [[-26,-92,9,4],[-18,-37,9,2],[6,-18,3,1],[20,-31,4,1],[-4,-6,3,2],[3.7,-5,2.7,2]] as const) {
    for (let i = 0; i < 56; i++) {
      const a = random() * 2 * Math.PI;
      const r = 0.48 + 0.9 * random();
      const w = radius * (0.037 + 0.16 * random());
      const h = peak * (1.04 - r + random() * 0.46);
      block(x + Math.cos(a) * r * radius, z + Math.sin(a) * r * radius * 0.72,
        h, w, w * (0.5 + random()), a, 1, Math.min(-0.6, h - w));
    }
  }
  // A fan of spalled chips and slanted capstones below the fractured lip.
  for (let i = 0; i < 56; i++) {
    const side = i % 2 ? 1 : -1;
    const r = 0.045 + 0.17 * random();
    const x = side * (1.4 + random() * 2.6);
    const z = -3.4 - 1.8 * random();
    const y = (side < 0 ? 2.61 : 2.41) - 0.18 * (x - side * 2.75) + 0.16 * (z + 4.2);
    block(x,z,y + r * random(),r,0.74*r,random()*4,1,y-0.28);
  }
  // Vertical joints split the seaward edge into stacks, with broken toes.
  block(-27.4,-46,4.1,1.94,2.25,-0.6,3);
  block(-22.1,-39,2.74,1.58,1.62,0.55,3);
  block(-15.6,-37,2.49,1.38,1.95,1.12,2);
  block(-11.6,-38,1.52,0.74,1.2,0.45,2);
  block(6.54,-18.4,1.37,0.51,0.86,0.98,3);
  block(5.68,-17.6,1.38,0.53,0.84,0.38,2);
  block(4.9,-16.2,1.18,0.5,0.77,0.06,2);
  block(7.7,-17.4,0.93,0.49,0.65,0.04,2);
  block(15.8,-32,1.34,1.84,2.44,0.34,3);
  block(17.1,-32,1.63,0.88,1.33,0.41,2);
  block(-3.45,-6.3,2.17,0.7,1.19,-0.21,4);
  block(-2.66,-6.14,1.56,0.53,0.6,0.87,2);
  block(2.56,-5.92,1.49,0.7,1.3,-0.4,3);
  block(-1.38,-2.57,1.96,1.28,0.62,0.52,4);
  block(0.49,-2.1,1.41,0.51,0.78,0.64,2);
  block(6.75,-18.63,1.64,0.32,0.63,0.69,3);
  block(6.31,-18.43,1.92,0.24,0.57,0.53,3);
  block(6.09,-18.4,1.74,0.24,0.43,0.18,2);
  block(5.17,-16.55,1.36,0.31,0.43,0.83,3);
  block(4.41,-16.28,0.85,0.32,0.66,0.52,2);
  block(3.85,-16.44,0.9,0.38,0.26,0.27,2);
  block(3.38,-16.9,0.57,0.32,0.41,0.67,2);
  block(-2.38,-3.44,2.74,0.57,0.36,0.27,2);
  block(-1.07,-3.04,2.43,0.33,0.23,0.69,2);
  block(-1.2,-3.49,2.45,0.39,0.27,0.26,2);
  return new Float32Array(vertices);
}
