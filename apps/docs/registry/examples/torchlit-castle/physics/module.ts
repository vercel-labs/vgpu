import text from './engine.generated';
import { PAGES } from './layout';

/** What the browser allows. `shared` memory needs an isolated page, and 64-bit memory Safari 27.3 or newer. */
export interface EngineSupport { readonly shared: boolean; readonly wide: boolean }

export function engineSupport(): EngineSupport {
  // Some browsers and Node 22 run modules with 64-bit memory, but cannot create that memory from here.
  let wide = WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 5, 4, 1, 5, 1, 1]));
  try {
    new WebAssembly.Memory({ address: 'i64', initial: 0n, maximum: 0n } as unknown as WebAssembly.MemoryDescriptor);
  } catch {
    wide = false;
  }
  return { shared: globalThis.crossOriginIsolated === true, wide };
}

/**
 * The engine's bytes for this browser. Zero verified the module for shared, 64-bit memory. Without
 * shared memory, one flag of its import changes. Without 64-bit memory, every instruction is swapped
 * for its 32-bit twin of the same size, which works because each address is a masked 32-bit index
 * that gets widened. Zero has not verified those copies; the tests check that all of them compute
 * the same bytes.
 */
export function engineBytes({ shared, wide }: EngineSupport): Uint8Array<ArrayBuffer> {
  const b = Uint8Array.from(atob(text.replaceAll('\n', '')), (c) => c.charCodeAt(0));
  let at = 8;
  const leb = () => {
    let value = 0, shift = 0, x: number;
    do { x = b[at++]!; value += (x & 127) * 2 ** shift; shift += 7; } while (x & 128);
    return value;
  };
  const skip = () => { while (b[at++]! & 128); };
  const refuse = (what: string): never => { throw new Error(`engine: cannot narrow ${what} at byte ${at - 1}`); };
  function body(end: number) {
    for (let n = leb(); n > 0; n--) { leb(); if (b[at] === 0x7e) b[at] = 0x7f; at++; } // i64 locals only ever hold addresses
    while (at < end) {
      const start = at, op = b[at++]!;
      // An i64.const is an address, unless it is about to be stored or says how long to wait.
      if (op === 0x42) { skip(); if (b[at] !== 0x37 && !(b[at] === 0xfe && b[at + 1] === 0x01)) b[start] = 0x41; }
      else if (op === 0xad) b[start] = 0x01; // i64.extend_i32_u -> nop
      else if (op === 0x7c) b[start] = 0x6a; // i64.add -> i32.add
      else if (op >= 0x28 && op <= 0x3e) { skip(); skip(); }
      else if (op === 0x43) at += 4;
      else if ([0x02, 0x03, 0x04].includes(op)) at++;
      else if ([0x0c, 0x0d, 0x10, 0x20, 0x21, 0x22, 0x23, 0x24, 0x41].includes(op)) skip();
      else if (op === 0xfe) { // the 32-bit atomics the engine uses
        if (![0x00, 0x01, 0x10, 0x17, 0x1e, 0x25, 0x48].includes(leb())) refuse('an atomic');
        skip();
        skip();
      } else if (op === 0xfc) { if (leb() !== 11) refuse('a bulk instruction'); at++; }
      else if (op === 0xfd) {
        const sub = leb();
        if (sub <= 11) { skip(); skip(); }
        else if (sub === 12 || sub === 13) at += 16;
        else if (sub >= 21 && sub <= 34) at++;
        else if (sub >= 84 && sub <= 93) refuse('a lane access');
      } else if ((op >= 0x50 && op <= 0x5a) || (op >= 0x79 && op <= 0x8a) || [0xa7, 0xac, 0xb4, 0xb5, 0xb9, 0xba, 0xbd, 0xbf, 0x44].includes(op)) refuse('an instruction');
    }
  }
  while (at < b.length) {
    const id = b[at++]!, end = leb() + at;
    if (id === 2) {
      const limits = at + 13; // after one import, "env" "memory"
      if (b[limits] !== 0x07) refuse('the imported memory');
      b[limits] = (shared ? 0x03 : 0x01) | (wide ? 0x04 : 0);
    }
    if (id === 10 && !wide) for (let n = leb(); n > 0; n--) { const stop = leb() + at; body(stop); at = stop; }
    at = end;
  }
  return b;
}

export function engineMemory({ shared, wide }: EngineSupport): WebAssembly.Memory {
  const limits = wide ? { address: 'i64', initial: BigInt(PAGES), maximum: BigInt(PAGES) } : { initial: PAGES, maximum: PAGES };
  return new WebAssembly.Memory({ ...limits, shared } as unknown as WebAssembly.MemoryDescriptor); // TypeScript has no 64-bit memory yet
}
