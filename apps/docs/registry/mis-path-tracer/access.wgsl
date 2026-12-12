import { MisMaterial } from "./mis-path-tracer.wgsl";
// Caller adapter: materials is declared in the trace entry. Match the original triangle order.
export fn misMaterial(id: u32) -> MisMaterial { return materials[id]; }
