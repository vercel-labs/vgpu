import { SahBvhNode, SahBvhTriangle } from "./types.wgsl";
export fn sahBvhCount() -> u32 { return arrayLength(&nodes); }
export fn sahBvhNode(i: u32) -> SahBvhNode { return nodes[i]; }
export fn sahBvhIndex(i: u32) -> u32 { return order[i]; }
export fn sahBvhTriangle(id: u32) -> SahBvhTriangle { return triangles[id]; }
