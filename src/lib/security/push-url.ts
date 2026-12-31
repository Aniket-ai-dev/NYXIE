import dns from "node:dns";
import https from "node:https";
import net from "node:net";

const EXACT_ALLOWED_PUSH_HOSTS = new Set([
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
]);

const SUFFIX_ALLOWED_PUSH_HOSTS = [
  ".push.apple.com",
  ".notify.windows.com",
  ".push.services.mozilla.com",
] as const;

export function normalizePushHostname(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/\.+$/, "");
}

export function isAllowedPushHostname(rawHostname: string): boolean {
  const host = normalizePushHostname(rawHostname);
  if (!host) return false;
  if (net.isIP(host) !== 0) return false;
  if (host === "localhost" || host.endsWith(".localhost")) return false;
  if (EXACT_ALLOWED_PUSH_HOSTS.has(host)) return true;
  return SUFFIX_ALLOWED_PUSH_HOSTS.some(
    (suffix) => host.endsWith(suffix) && host.length > suffix.length
  );
}

export function isAllowedPushEndpointUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== "443") return false;
  return isAllowedPushHostname(parsed.hostname);
}

function parseIpv4Octets(ip: string): [number, number, number, number] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => Number.parseInt(p, 10));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return nums as [number, number, number, number];
}

export function isPrivateOrReservedIpv4(ip: string): boolean {
  const oct = parseIpv4Octets(ip);
  if (!oct) return true;
  const [a, b, c] = oct;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 127) return true; // Loopback
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 0 && c === 0) return true; // IETF protocol assignments
  if (a === 192 && b === 0 && c === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().split("%")[0] ?? "";
  const version = net.isIP(ip);
  if (version === 4) return isPrivateOrReservedIpv4(ip);
  if (version !== 6) return true;

  // Handle IPv4-mapped IPv6 (::ffff:a.b.c.d or hex form)
  const v4MappedDotted = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (v4MappedDotted) {
    return isPrivateOrReservedIpv4(v4MappedDotted[1]!);
  }
  if (ip === "::" || ip === "::1") return true;
  if (ip.startsWith("fc") || ip.startsWith("fd")) return true; // ULA fc00::/7
  if (/^fe[89ab]/.test(ip)) return true; // Link-local fe80::/10
  if (ip.startsWith("ff")) return true; // Multicast ff00::/8
  if (ip.startsWith("2001:db8:")) return true; // Documentation
  if (ip.startsWith("64:ff9b:") || ip.startsWith("::ffff:")) return true;
  return false;
}

export async function assertSafePushEndpointResolved(
  rawUrl: string
): Promise<{ hostname: string; addresses: dns.LookupAddress[] }> {
  if (!isAllowedPushEndpointUrl(rawUrl)) {
    throw new Error("Push endpoint host is not an approved Web Push provider.");
  }
  const hostname = normalizePushHostname(new URL(rawUrl).hostname);
  const addresses = await dns.promises.lookup(hostname, {
    all: true,
    verbatim: true,
  });
  if (!addresses.length) {
    throw new Error("Push endpoint hostname failed to resolve.");
  }
  for (const entry of addresses) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new Error(
        "Push endpoint resolved to a restricted or non-public IP address."
      );
    }
  }
  return { hostname, addresses };
}

/**
 * Connection-time DNS validation Agent for Web Push outbound HTTPS requests.
 * Mitigates DNS rebinding / TOCTOU by checking every resolved IP address inside
 * Node's socket lookup callback right before TCP/TLS connect.
 */
export function createSsrfSafePushAgent(): https.Agent {
  return new https.Agent({
    keepAlive: false,
    lookup(hostname, options, callback) {
      if (!isAllowedPushHostname(hostname)) {
        callback(
          new Error("Blocked outbound push connection to unapproved host."),
          "",
          4
        );
        return;
      }

      dns.lookup(hostname, { ...options, all: true }, (err, results) => {
        if (err) {
          callback(err, "", 4);
          return;
        }
        const list = Array.isArray(results) ? results : [];
        if (list.length === 0) {
          callback(new Error("Push host did not resolve to any address."), "", 4);
          return;
        }
        for (const addr of list) {
          if (isPrivateOrReservedIp(addr.address)) {
            callback(
              new Error(
                "Blocked outbound push connection to restricted IP address."
              ),
              "",
              4
            );
            return;
          }
        }

        if (options && typeof options === "object" && options.all) {
          (
            callback as unknown as (
              e: NodeJS.ErrnoException | null,
              a: dns.LookupAddress[]
            ) => void
          )(null, list);
          return;
        }
        const first = list[0]!;
        callback(null, first.address, first.family);
      });
    },
  });
}
