import net from 'node:net';
import type { Request } from 'express';
import type { ClientNetworkInfo, IpVersion } from '../types/logging.types.js';

const PRIVATE_IPV4_CIDRS = [
  '10.0.0.0/8',
  '172.16.0.0/12',
  '192.168.0.0/16',
  '169.254.0.0/16',
  '100.64.0.0/10',
];

const PRIVATE_IPV6_CIDRS = ['fc00::/7', 'fe80::/10'];

/**
 * Strips port numbers, brackets, and IPv4-mapped IPv6 prefixes (`::ffff:`).
 */
export function normalizeIpAddress(rawIp: string | undefined | null): string | null {
  if (!rawIp || typeof rawIp !== 'string') {
    return null;
  }

  let candidate = rawIp.trim();
  if (!candidate) {
    return null;
  }

  // Remove IPv6 zone index if present (e.g., fe80::1%eth0)
  const zoneIndex = candidate.indexOf('%');
  if (zoneIndex !== -1) {
    candidate = candidate.slice(0, zoneIndex);
  }

  // Handle bracketed IPv6 with optional port: [::1]:54321
  if (candidate.startsWith('[')) {
    const endBracket = candidate.indexOf(']');
    if (endBracket !== -1) {
      candidate = candidate.slice(1, endBracket);
    }
  } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(candidate)) {
    // Strip IPv4 port: 192.168.1.10:5000 -> 192.168.1.10
    candidate = candidate.slice(0, candidate.lastIndexOf(':'));
  }

  // Convert IPv4-mapped IPv6 (::ffff:127.0.0.1) to plain IPv4
  if (candidate.toLowerCase().startsWith('::ffff:')) {
    const mapped = candidate.slice(7);
    if (net.isIPv4(mapped)) {
      return mapped;
    }
  }

  const version = net.isIP(candidate);
  if (version === 0) {
    return null;
  }

  return candidate.toLowerCase();
}

export function getIpVersion(ip: string | null): IpVersion {
  if (!ip) return 'unknown';
  const version = net.isIP(ip);
  if (version === 4) return 'IPv4';
  if (version === 6) return 'IPv6';
  return 'unknown';
}

function ipv4ToBigInt(ip: string): bigint {
  const parts = ip.split('.').map((octet) => Number.parseInt(octet, 10));
  return (
    (BigInt(parts[0]) << 24n) |
    (BigInt(parts[1]) << 16n) |
    (BigInt(parts[2]) << 8n) |
    BigInt(parts[3])
  );
}

function ipv6ToBigInt(ip: string): bigint {
  let normalized = ip.toLowerCase();

  // Expand IPv4-embedded suffix if present
  const lastColon = normalized.lastIndexOf(':');
  const tail = normalized.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = ipv4ToBigInt(tail);
    const high = Number((v4 >> 16n) & 0xffffn).toString(16);
    const low = Number(v4 & 0xffffn).toString(16);
    normalized = `${normalized.slice(0, lastColon)}:${high}:${low}`;
  }

  const halves = normalized.split('::');
  let groups: string[] = [];
  if (halves.length === 2) {
    const left = halves[0] ? halves[0].split(':') : [];
    const right = halves[1] ? halves[1].split(':') : [];
    const missing = 8 - (left.length + right.length);
    groups = [...left, ...Array<string>(Math.max(0, missing)).fill('0'), ...right];
  } else {
    groups = normalized.split(':');
  }

  let value = 0n;
  for (const group of groups) {
    value = (value << 16n) + BigInt(Number.parseInt(group || '0', 16));
  }
  return value;
}

export function isIpInCidr(ip: string, cidr: string): boolean {
  const normalizedIp = normalizeIpAddress(ip);
  if (!normalizedIp) return false;

  const [rawRange, rawPrefix] = cidr.trim().split('/');
  const normalizedRange = normalizeIpAddress(rawRange);
  if (!normalizedRange) return false;

  const ipVer = net.isIP(normalizedIp);
  const rangeVer = net.isIP(normalizedRange);
  if (ipVer === 0 || ipVer !== rangeVer) {
    return false;
  }

  const maxBits = ipVer === 4 ? 32 : 128;
  const prefix = rawPrefix === undefined ? maxBits : Number.parseInt(rawPrefix, 10);
  if (Number.isNaN(prefix) || prefix < 0 || prefix > maxBits) {
    return false;
  }

  if (prefix === 0) {
    return true;
  }

  const ipInt = ipVer === 4 ? ipv4ToBigInt(normalizedIp) : ipv6ToBigInt(normalizedIp);
  const rangeInt = ipVer === 4 ? ipv4ToBigInt(normalizedRange) : ipv6ToBigInt(normalizedRange);
  const shift = BigInt(maxBits - prefix);

  return (ipInt >> shift) === (rangeInt >> shift);
}

export function isIpInAnyCidr(ip: string | null, cidrs: string[]): boolean {
  if (!ip) return false;
  return cidrs.some((cidr) => isIpInCidr(ip, cidr));
}

export function isLoopbackIp(ip: string | null): boolean {
  if (!ip) return false;
  return isIpInCidr(ip, '127.0.0.0/8') || isIpInCidr(ip, '::1/128');
}

export function isPrivateIp(ip: string | null): boolean {
  if (!ip) return false;
  return (
    isIpInAnyCidr(ip, PRIVATE_IPV4_CIDRS) ||
    isIpInAnyCidr(ip, PRIVATE_IPV6_CIDRS)
  );
}

function parseForwardedForHeader(headerValue: string | string[] | undefined): string[] {
  if (!headerValue) return [];
  const raw = Array.isArray(headerValue) ? headerValue.join(',') : headerValue;
  return raw
    .split(',')
    .map((entry) => normalizeIpAddress(entry))
    .filter((ip): ip is string => ip !== null);
}

/**
 * Extracts client IP without blindly trusting X-Forwarded-For.
 * Forwarded headers are only honored when the direct TCP peer (socketRemoteAddress)
 * belongs to the configured trusted proxy CIDRs.
 */
export function extractClientNetworkInfo(
  req: Pick<Request, 'headers' | 'socket' | 'ip'>,
  trustedProxyCidrs: string[],
): ClientNetworkInfo {
  const socketIp = normalizeIpAddress(req.socket?.remoteAddress ?? req.ip);
  const forwardedChain = parseForwardedForHeader(req.headers['x-forwarded-for']);
  const realIpHeader = normalizeIpAddress(
    typeof req.headers['x-real-ip'] === 'string' ? req.headers['x-real-ip'] : undefined,
  );

  const socketIsTrustedProxy = isIpInAnyCidr(socketIp, trustedProxyCidrs);
  const hasForwardedHeaders = forwardedChain.length > 0 || realIpHeader !== null;

  if (!socketIsTrustedProxy) {
    return {
      ip: socketIp,
      ipVersion: getIpVersion(socketIp),
      isLoopback: isLoopbackIp(socketIp),
      isPrivate: isPrivateIp(socketIp),
      trustedProxyUsed: false,
      socketRemoteAddress: socketIp,
      forwardedChain,
      untrustedForwardedHeader: hasForwardedHeaders,
    };
  }

  // Walk X-Forwarded-For right-to-left to find the first untrusted client IP
  let resolvedIp: string | null = null;
  if (forwardedChain.length > 0) {
    for (let i = forwardedChain.length - 1; i >= 0; i -= 1) {
      const hop = forwardedChain[i];
      if (!isIpInAnyCidr(hop, trustedProxyCidrs)) {
        resolvedIp = hop;
        break;
      }
    }
    if (!resolvedIp) {
      resolvedIp = forwardedChain[0];
    }
  } else if (realIpHeader) {
    resolvedIp = realIpHeader;
  } else {
    resolvedIp = socketIp;
  }

  return {
    ip: resolvedIp,
    ipVersion: getIpVersion(resolvedIp),
    isLoopback: isLoopbackIp(resolvedIp),
    isPrivate: isPrivateIp(resolvedIp),
    trustedProxyUsed: hasForwardedHeaders && resolvedIp !== socketIp,
    socketRemoteAddress: socketIp,
    forwardedChain,
    untrustedForwardedHeader: false,
  };
}
