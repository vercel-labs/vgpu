// Three decisions about speed: when to draw, how many pixels, and how well.
const STEP = 1000 / 60;

/**
 * No more than 60 frames a second. Ask once per refresh of the display whether to draw: at 75 Hz it
 * skips one refresh in five, at 120 Hz every other. Waiting for "16.7 ms since the last frame" would
 * give 37 frames a second on the first.
 */
export function createLimiter(): (now: number) => boolean {
  let due = 0, beat = STEP, last: number | undefined;
  return (now) => {
    if (last !== undefined) beat += (Math.min(now - last, 50) - beat) * 0.05;
    last = now;
    if (beat > STEP * 0.94) { due = now + STEP; return true; } // the display is no faster than that itself
    if (now < due - 1) return false;
    due = Math.max(due + STEP, now);
    return true;
  };
}

export type Tier = 'high' | 'low';
export type Mode = 'auto' | Tier;
/** The fewest and most pixels that each tier may draw. */
export type Bounds = Readonly<Record<Tier, { readonly least: number; readonly most: number }>>;

/**
 * Keeps 60 frames a second by drawing less, and draws more again when it can. First it draws fewer
 * pixels, down to the least that still looks good in high quality, and then it turns to low.
 *
 * GPUs slow their clock when there is little to do, so how long a frame takes does not tell what a
 * bigger one would. The only way to know is to try: a step up that fails is undone within half a
 * second, and the next try waits twice as long. A size that has held before is another matter: if it
 * was lost, something else kept the GPU busy, so go back to it soon.
 */
export function createGovernor({ start, bounds, mode = 'auto' }: { readonly start: number; readonly bounds: Bounds; readonly mode?: Mode }) {
  let tier: Tier = 'high', pixels = 0, since: number | undefined, last = 0, rose = -Infinity, good = 0, bad = 0, patience = 2, held = 0, leap = false, wait = 20, strikes = 0;
  let proven = { high: 0, low: 0 }; // the most pixels that ever held for five seconds
  let gaps: number[] = [], times: number[] = [];
  const middle = (list: readonly number[]) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;
  const sure = () => 1.02 * (tier === 'low' && proven.high ? bounds.low.most : proven[tier]); // whatever managed high manages low
  const set = (n: number) => { pixels = Math.round(Math.max(bounds[tier].least, Math.min(bounds[tier].most, n))); good = bad = held = 0; };
  /** `auto` decides for itself. `high` and `low` stay as they are, whatever the frame rate. */
  function choose(next: Mode) {
    mode = next;
    tier = mode === 'low' ? 'low' : 'high';
    [since, rose, patience, leap, wait, strikes, proven] = [undefined, -Infinity, 2, false, 20, 0, { high: 0, low: 0 }];
    set(mode === 'auto' ? start : bounds[tier].most);
  }
  choose(mode);
  return {
    get pixels() { return pixels; },
    get tier() { return tier; },
    get mode() { return mode; },
    choose,
    /** One finished frame took the GPU this long, from submit to done. */
    gpu(ms: number) { times.push(ms); },
    /** The page was hidden or busy with something else: don't judge what follows by what came before. */
    rest() { since = undefined; },
    /** A larger or smaller window changes what there is to gain. */
    limit(to: Bounds) { bounds = to; set(mode === 'auto' ? pixels : bounds[tier].most); },
    /** Call once a drawn frame. True when `pixels` or `tier` has changed. */
    frame(now: number): boolean {
      if (mode !== 'auto') return false;
      if (since === undefined) { since = last = now; times = []; gaps = []; return false; }
      gaps.push(now - last);
      last = now;
      if (now - since < 500) return false;
      const kept = Math.min(1, (gaps.length * STEP) / (now - since)), ms = middle(times); // the middle one: now and then a browser reports a frame very late
      since = now;
      times = [];
      gaps = [];
      const before = pixels, was = tier, least = Math.round(bounds[tier].least), most = Math.round(bounds[tier].most);
      // Frames also go missing when the page or the browser stalls. Drawing less would not help then.
      if ((kept < 0.85 && ms > STEP * 0.9) || ms > STEP * 1.3) {
        const trial = now - rose < 4000;
        good = held = 0;
        if (++bad < (trial ? 1 : 2)) return false;
        // One failed try counts once. What goes wrong in the next seconds is not held against it again.
        const known = pixels <= sure();
        if (trial && known && ++strikes > 2) { proven[tier] = pixels * 0.7; if (tier === 'low') proven.high = 0; strikes = 0; }
        if (trial && leap) { // high quality is still too much
          if (!known) wait = Math.min(600, wait * 2);
          tier = 'low';
          set(bounds.low.most);
        } else if (pixels > least) {
          if (trial && !known) patience = Math.min(120, patience * 2);
          set(pixels * 0.72);
        } else if (tier === 'high') {
          tier = 'low';
          set(pixels);
        }
        rose = -Infinity;
        leap = false;
      } else {
        bad = 0;
        if (++held === 10) { proven[tier] = Math.max(proven[tier], pixels); leap = false; strikes = 0; }
        if (held % 120 === 0) { patience = Math.max(2, patience / 2); wait = Math.max(20, wait / 2); }
        if (!(kept > 0.95 && ms < STEP * 0.95)) return false;
        good++;
        const next = Math.min(most, pixels * 1.4), soon = 2 << strikes;
        if (pixels < most && good >= (next <= sure() ? soon : patience)) { set(next); rose = now; }
        else if (pixels >= most && tier === 'low' && good >= (bounds.high.least <= proven.high ? soon : wait)) { tier = 'high'; leap = true; set(bounds.high.least); rose = now; }
      }
      return pixels !== before || tier !== was;
    },
  };
}
