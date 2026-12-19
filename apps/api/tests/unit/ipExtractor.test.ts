import '../setupTestEnv.js';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Request } from 'express';
import {
  extractClientNetworkInfo,
  getIpVersion,
  isIpInCidr,
  normalizeIpAddress,
} from '../../src/logging/utils/ipExtractor.js';

function mockReq(options: {
  remoteAddress?: string;
  headers?: Record<string, string>;
}): Pick<Request, 'headers' | 'socket' | 'ip'> {
  return {
    headers: options.headers ?? {},
    socket: { remoteAddress: options.remoteAddress } as Request['socket'],
    ip: options.remoteAddress,
  };
}

describe('IP Extractor (IPv4, IPv6, Docker & Proxy Trust)', () => {
  const trustedProxies = ['127.0.0.1/32', '::1/128', '172.16.0.0/12', '10.0.0.0/8'];

  it('normalizes IPv4-mapped IPv6 addresses and extracts IPv4', () => {
    const normalized = normalizeIpAddress('::ffff:192.168.1.45');
    assert.equal(normalized, '192.168.1.45');
    assert.equal(getIpVersion(normalized), 'IPv4');
  });

  it('supports native IPv6 addresses including loopback and compressed notation', () => {
    const req = mockReq({ remoteAddress: '2001:0db8:85a3:0000:0000:8a2e:0370:7334' });
    const info = extractClientNetworkInfo(req, trustedProxies);
    assert.equal(info.ipVersion, 'IPv6');
    assert.equal(info.ip, '2001:0db8:85a3:0000:0000:8a2e:0370:7334');
    assert.equal(isIpInCidr('2001:db8::1', '2001:db8::/32'), true);

    const loopbackReq = mockReq({ remoteAddress: '::1' });
    const loopbackInfo = extractClientNetworkInfo(loopbackReq, trustedProxies);
    assert.equal(loopbackInfo.ip, '::1');
    assert.equal(loopbackInfo.ipVersion, 'IPv6');
    assert.equal(loopbackInfo.isLoopback, true);
  });

  it('honors X-Forwarded-For right-to-left only when direct peer is a trusted proxy (Docker/Nginx)', () => {
    const req = mockReq({
      remoteAddress: '172.18.0.5',
      headers: {
        'x-forwarded-for': '203.0.113.195, 10.0.0.4',
      },
    });

    const info = extractClientNetworkInfo(req, trustedProxies);
    assert.equal(info.trustedProxyUsed, true);
    assert.equal(info.untrustedForwardedHeader, false);
    assert.equal(info.ip, '203.0.113.195');
    assert.equal(info.ipVersion, 'IPv4');
  });

  it('ignores spoofed X-Forwarded-For when direct peer is NOT a trusted proxy', () => {
    const req = mockReq({
      remoteAddress: '198.51.100.22',
      headers: {
        'x-forwarded-for': '127.0.0.1',
      },
    });

    const info = extractClientNetworkInfo(req, trustedProxies);
    assert.equal(info.trustedProxyUsed, false);
    assert.equal(info.untrustedForwardedHeader, true);
    assert.equal(info.ip, '198.51.100.22');
  });
});
