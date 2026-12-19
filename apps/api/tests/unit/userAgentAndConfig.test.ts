import '../setupTestEnv.js';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { describe, it } from 'node:test';
import { loadEnvConfig } from '../../src/config/env.js';
import { createAppLogger } from '../../src/logging/core/logger.js';
import { parseUserAgent } from '../../src/logging/utils/userAgentParser.js';

describe('User-Agent Parser & Environment Configuration', () => {
  it('parses desktop browser, OS, and device type accurately', () => {
    const ua =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const parsed = parseUserAgent(ua);

    assert.equal(parsed.browser, 'Chrome');
    assert.equal(parsed.os, 'Windows');
    assert.equal(parsed.deviceType, 'desktop');
  });

  it('parses CLI tools and sanitizes log-injection payloads in User-Agent', () => {
    const parsed = parseUserAgent('curl/8.7.1\r\nFAKE_LOG');
    assert.equal(parsed.browser, 'curl');
    assert.equal(parsed.deviceType, 'cli/bot');
    assert.equal(/[\r\n]/.test(parsed.raw), false);
  });

  it('enforces production configuration: JSON logs only, debug disabled, DB persistence enabled', () => {
    const prodConfig = loadEnvConfig({
      NODE_ENV: 'production',
      LOG_PRETTY: 'true',
      API_PORT: '5000',
    });

    assert.equal(prodConfig.NODE_ENV, 'production');
    assert.equal(prodConfig.resolvedLogPretty, false);
    assert.equal(prodConfig.resolvedLogLevel, 'info');
    assert.equal(prodConfig.resolvedLogDbEnabled, true);

    const lines: string[] = [];
    const memoryStream = new Writable({
      write(chunk, _encoding, callback) {
        lines.push(chunk.toString());
        callback();
      },
    });

    const prodLogger = createAppLogger({ config: prodConfig, destination: memoryStream });
    prodLogger.debug({ secret: 'should-not-log' }, 'debug event');
    prodLogger.info({ password: 'secret-value', action: 'HEALTH_CHECK' }, 'prod json log');

    assert.equal(lines.length, 1);
    const parsed = JSON.parse(lines[0]);
    assert.equal(parsed.level, 'INFO');
    assert.equal(parsed.environment, 'production');
    assert.equal(parsed.password, '[REDACTED]');
    assert.equal(parsed.msg, 'prod json log');
  });
});
