@group(0) @binding(0) var<storage,read> total: array<u32>;
@group(0) @binding(1) var<storage,read_write> args: array<u32>;
@compute @workgroup_size(1) fn cs_main() {
  args[0]=144u; args[1]=total[0]; args[2]=0u; args[3]=0u; args[4]=0u;
}
