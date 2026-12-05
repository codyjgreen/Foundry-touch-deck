// Address helpers: keep deck clients on the LAN and the bridge on loopback.
import os from "node:os";

const strip = (ip = "") => ip.replace(/^::ffff:/, "");

export function isLoopback(ip) {
  ip = strip(ip);
  return ip === "::1" || ip.startsWith("127.");
}

export function isPrivate(ip) {
  ip = strip(ip);
  if (isLoopback(ip)) return true;
  if (/^10\./.test(ip) || /^192\.168\./.test(ip) || /^169\.254\./.test(ip)) return true;
  const m = ip.match(/^172\.(\d+)\./);
  if (m && +m[1] >= 16 && +m[1] <= 31) return true;
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip)) return true; // CGNAT / Tailscale
  return /^f[cd][0-9a-f]{2}:/i.test(ip) || /^fe80:/i.test(ip);
}

const VIRTUAL_IF = /^(docker|br-|veth|virbr|vmnet|vboxnet|utun|tun|tap|zt|vEthernet|Hyper-V|VirtualBox|VMware)/i;

/** LAN IPv4 addresses, real NICs first (skips Docker/WSL/VM bridges that confuse users). */
export function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (VIRTUAL_IF.test(name)) continue;
    for (const i of list ?? []) if (i.family === "IPv4" && !i.internal) out.push(i.address);
  }
  const rank = (a) => (a.startsWith("192.168.") ? 0 : a.startsWith("10.") ? 1 : 2);
  return out.sort((a, b) => rank(a) - rank(b));
}

/**
 * DNS-rebinding defence: only answer requests addressed to this machine by IP, localhost,
 * a LAN-style name (*.local, *.lan, *.home.arpa, *.ts.net) or its own hostname, plus any
 * names listed in config "allowedHosts".
 */
export function isAllowedHost(hostHeader, extra = []) {
  if (!hostHeader) return false;
  let host = String(hostHeader).toLowerCase();
  host = host.startsWith("[") ? host.slice(1, host.indexOf("]")) : host.replace(/:\d+$/, "");
  if (host === "localhost" || /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) return true;
  if (/\.(local|lan|home\.arpa|internal|ts\.net)$/.test(host)) return true;
  const me = os.hostname().toLowerCase();
  if (host === me || host === me.split(".")[0]) return true;
  return extra.map((h) => String(h).toLowerCase()).includes(host);
}
