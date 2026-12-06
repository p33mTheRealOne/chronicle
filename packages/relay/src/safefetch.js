import dns from 'node:dns';
import net from 'node:net';
import { fetch as ufetch, Agent } from 'undici';

// A relay fetches addresses that strangers submit. That is a classic SSRF risk, so: only public IPs,
// checked again at connect time (defeats DNS rebinding), redirects only within the same host.
export function isPrivateIp(ip) {
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    if (l === '::' || l === '::1') return true;
    const m = l.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/); if (m) return isPrivateIp(m[1]);
    return /^f[cd]/.test(l) || /^fe[89ab]/.test(l) || l.startsWith('ff') || l.startsWith('2001:db8') || l.startsWith('64:ff9b');
  }
  const p = ip.split('.').map(Number); if (p.length !== 4 || p.some((x) => !(x >= 0 && x <= 255))) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 0) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || (a === 192 && b === 88);
}

export function makeSafeFetch({ allowPrivate = false, maxRedirects = 3 } = {}) {
  const lookup = (hostname, opts, cb) => dns.lookup(hostname, { ...opts, all: true }, (err, addrs) => {
    if (err) return cb(err);
    const bad = addrs.find((a) => isPrivateIp(a.address));
    if (bad && !allowPrivate) return cb(new Error('blocked: address ' + bad.address + ' is not public'));
    return opts.all ? cb(null, addrs) : cb(null, addrs[0].address, addrs[0].family);
  });
  const agent = new Agent({ connect: { lookup }, headersTimeout: 10_000, bodyTimeout: 10_000, maxResponseSize: 9 * 1024 * 1024 });
  return async function safeFetch(url, init = {}) {
    let u = new URL(url); const host0 = u.hostname;
    for (let i = 0; i <= maxRedirects; i++) {
      if (net.isIP(u.hostname.replace(/^\[|\]$/g, '')) && isPrivateIp(u.hostname.replace(/^\[|\]$/g, '')) && !allowPrivate) throw new Error('blocked: private address');
      if (!['http:', 'https:'].includes(u.protocol)) throw new Error('blocked: protocol');
      let res;
      try { res = await ufetch(u, { ...init, dispatcher: agent, redirect: 'manual' }); }
      catch (e) { throw new Error(e.cause?.message || e.message); } // undici hides the real reason (e.g. our block) in .cause
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        const next = new URL(res.headers.get('location'), u); await res.body?.cancel().catch(() => {});
        if (next.hostname !== host0) throw new Error('blocked: redirect to another host');
        u = next; continue;
      }
      return res;
    }
    throw new Error('too many redirects');
  };
}
