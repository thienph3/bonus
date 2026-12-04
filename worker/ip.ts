/** Rate-limit bucket keys from the client IP (`CF-Connecting-IP`, set by the Cloudflare edge). */

/** Expand a compressed IPv6 address string to 8 colon-separated groups. */
function expandIPv6(ip: string): string[] {
  const h = ip.split('::')
  if (h.length !== 2) return ip.split(':')
  const l = h[0] ? h[0].split(':') : [], r = h[1] ? h[1].split(':') : []
  return [...l, ...Array<string>(8 - l.length - r.length).fill('0'), ...r]
}

/** Map a client IP to a rate-limit bucket key. IPv6 uses the /64 prefix; mapped IPv4 is treated as IPv4. */
export function ipKey(req: Request): string {
  const ip = (req.headers.get('CF-Connecting-IP') ?? '').trim().toLowerCase()
  if (!ip) return 'unknown'
  const m = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(ip)
  if (m) return m[1]!
  // Normalise each group (no leading zeros) so equivalent spellings share a bucket.
  return ip.includes(':') ? expandIPv6(ip).slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16)).join(':') + '::' : ip
}
