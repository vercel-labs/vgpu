// The memory map that engine.hex and engine.ts share. 240 MiB, but a browser only commits the pages
// that something touches.
export const MAX_THREADS = 8;
export const MAX_BODIES = 32768;
export const MAX_BATCHES = 32768; // 4 contacts each
export const MAX_CONTACTS = 131072;
export const TREE_NODES = 10922; // two 4-ary trees, 2+8+32+128+512+2048+8192 nodes
export const FIRST_LEAF_NODE = 2730;
export const CHUNK = 64, MAX_CHUNKS = 512; // sorted bodies handed to one thread at a time
export const COLORS = 16; // contact groups that never share a moving body; the rest are solved one by one
export const PAGES = 3840;

// Counters and tuning live in the first 256 bytes.
export const N = 0x00, BATCHES_N = 0x08, CACHE_N = 0x0c;
export const MANIFOLDS_N = 0x10, POINTS_N = 0x14, AWAKE_N = 0x18, DROPPED_N = 0x1c;
export const DT = 0x20, SUB_H = 0x24, BIAS_RATE = 0x28, MASS_SCALE = 0x2c;
export const IMPULSE_SCALE = 0x30, MAX_PUSH = 0x34, LINEAR_KEEP = 0x38, ANGULAR_KEEP = 0x3c;
export const GRAVITY_H = 0x40; // vec4, gravity * h
export const MARGIN = 0x50, SLOP = 0x54, SLEEP_SPEED2 = 0x58, SLEEP_TIME = 0x5c;
export const TETHERS_N = 0x60, INV_H = 0x64, SUBSTEPS = 0x68, SEAT = 0x6c;
export const PARALLEL_N = 0x70; // colours big enough to split between threads
export const TAIL = 0x74; // first batch of the part one thread solves alone
export const TOUCHED = 0x78, SLEEPERS_N = 0x7c; // an awake body met a sleeper; contacts kept for sleepers
export const TETHERS = 0x100; // 16 x { anchor xyz, length, body u32, stiffness, 0, 0 }

// Each on its own 128-byte cache line, because every thread hammers them.
export const ARRIVED = 0x800, EPOCH = 0x880, WAITING = 0x884, TALLY = 0x900, NEXT = 0x940, JOB = 0x980, THREADS_N = 0x984;

export const COLOR_COUNT = 0xa00, COLOR_BASE = 0xa80; // 17 x u32 each
export const CHUNKS = 0x1000; // { first contact u32, contacts, points, _ } x 512
export const HIST = 0x4000;
// One 16 KiB scratch area per thread. Offsets below are inside it.
export const SCRATCH = 0x10000, SCRATCH_SIZE = 0x4000;
export const MAN_N = 0x400, MAN_P = 0x410, MAN_F = 0x450;
export const WARM_N = 0x480, WARM_T = 0x490;
export const POLY_A = 0x500, POLY_B = 0x600, AXES = 0x780, SOA = 0x800, STACK = 0xc00, NEAR = 0x1000;

export const MASK = 0x40000, PARENT = 0x60000, TIMER = 0x80000, ISLE = 0xa0000, ASLEEP = 0xc0000;
export const KEYS = 0x100000, KEYS2 = 0x140000; // { morton u32, body u32 }
export const HASH = 0x200000, SLEEP_HASH = 0x300000, HASH_SIZE = 262144;
export const SOLVER = 0x400000; // 64 B: v,invMass | w~,0 | dx,0 | dtheta~,0
export const TREE = 0x600000; // 96 B: 4 children as min xyz, -max xyz
export const BODY = 0x800000; // 256 B
export const POS = 0x00, QUAT = 0x10, HALF = 0x20, INERTIA = 0x30;
export const R0 = 0x40, R1 = 0x50, R2 = 0x60, OMEGA = 0x70;
export const S0 = 0x80, S1 = 0x90, S2 = 0xa0, LO = 0xb0, HI = 0xc0;
export const RX = 0xd0, RY = 0xe0, RZ = 0xf0;

export const CACHE = 0x1000000, SLEEP_CACHE = 0x1800000; // 64 B: key,0,0,0 | features x4 | normal impulses x4 | friction xyz, twist
export const SEATS = 0x2000000, SEAT_SIZE = 0x200000, SEAT_ORDER = 0x100000; // snapshots for the renderer: poses, then tree order
export const BATCH = 0x2800000, BATCH_SIZE = 0x500;
// Four lanes per field, 16 B each.
export const B_A = 0x00, B_B = 0x10, B_KEY = 0x20, B_COUNT = 0x30;
export const B_N = 0x40, B_T1 = 0x70, B_T2 = 0xa0, B_MU = 0xd0;
export const B_ROW1 = 0xe0, B_ROW2 = 0x160, B_ROW3 = 0x1e0; // JA xyz, JB xyz, mass, impulse
export const B_RADIUS = 0x260, B_BOUNCE = 0x270;
export const B_POINT = 0x280, POINT_SIZE = 0xa0; // JA xyz, JB xyz, separation, mass, impulse, feature

// Contacts as the collision threads find them, one list per thread.
export const CONTACTS = 0x5000000, CONTACT_LIST = 0x1400000, CONTACT = 0xa0;
export const C_N = 0x00, C_WARM_T = 0x10, C_A = 0x20, C_B = 0x24, C_KEY = 0x28, C_COUNT = 0x2c;
export const C_P = 0x30, C_F = 0x70, C_WARM_N = 0x80, C_MU = 0x0c, C_BOUNCE = 0x90, C_BATCH = 0x94, C_LANE = 0x98, C_LIGHT = 0x9c; // 1 or 2: A or B sleeps on, too heavy to be woken by this touch
