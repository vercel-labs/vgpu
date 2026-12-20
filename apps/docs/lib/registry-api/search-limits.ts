import { isIP } from 'node:net';

// Only trust platform-provided addresses on Vercel. Shared proxies and local
// servers fall under the instance ceiling even when no caller IP is available.
export function clientAddress(headers: Headers) {
  const address = process.env.VERCEL === '1' && headers.get('x-vercel-forwarded-for');
  return address && isIP(address) ? address : undefined;
}

// Warm-instance load shedding, not a replacement for edge quotas. Memory is
// bounded by the instance allowance and addresses expire with the window.
export function createWindow(perAddress: number, perInstance: number) {
  const counts = new Map<string, number>();
  let until = 0;
  let total = 0;
  return (address?: string) => {
    const now = Date.now();
    if (now >= until) {
      counts.clear();
      total = 0;
      until = now + 60_000;
    }
    const count = address ? counts.get(address) ?? 0 : 0;
    if (total >= perInstance || count >= perAddress) return Math.ceil((until - now) / 1000);
    if (address) counts.set(address, count + 1);
    total++;
    return 0;
  };
}
