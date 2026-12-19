import { UAParser } from 'ua-parser-js';
import type { ParsedDeviceInfo } from '../types/logging.types.js';
import { sanitizeString } from './sanitizer.js';

export function parseUserAgent(rawUserAgent: string | string[] | undefined): ParsedDeviceInfo {
  const uaString = Array.isArray(rawUserAgent)
    ? rawUserAgent.join(' ')
    : rawUserAgent ?? '';

  const sanitizedRaw = sanitizeString(uaString, 500);
  if (!sanitizedRaw) {
    return {
      raw: '',
      browser: 'unknown',
      browserVersion: null,
      os: 'unknown',
      osVersion: null,
      deviceType: 'unknown',
    };
  }

  const parsed = UAParser(sanitizedRaw);
  const lower = sanitizedRaw.toLowerCase();

  let browser = parsed.browser.name ? sanitizeString(parsed.browser.name, 80) : 'unknown';
  let deviceType = parsed.device.type ? sanitizeString(parsed.device.type, 40) : '';

  if (browser === 'unknown') {
    if (lower.includes('curl/')) browser = 'curl';
    else if (lower.includes('postmanruntime')) browser = 'Postman';
    else if (lower.includes('insomnia')) browser = 'Insomnia';
    else if (lower.includes('expo') || lower.includes('reactnative') || lower.includes('okhttp')) {
      browser = 'MobileApp';
    }
  }

  if (!deviceType) {
    if (
      lower.includes('curl/') ||
      lower.includes('postman') ||
      lower.includes('bot') ||
      lower.includes('spider') ||
      lower.includes('python-requests') ||
      lower.includes('node-fetch') ||
      lower.includes('undici')
    ) {
      deviceType = 'cli/bot';
    } else if (lower.includes('expo') || lower.includes('okhttp') || lower.includes('cfnetwork')) {
      deviceType = 'mobile';
    } else if (parsed.browser.name) {
      deviceType = 'desktop';
    } else {
      deviceType = 'unknown';
    }
  }

  return {
    raw: sanitizedRaw,
    browser,
    browserVersion: parsed.browser.version ? sanitizeString(parsed.browser.version, 40) : null,
    os: parsed.os.name ? sanitizeString(parsed.os.name, 60) : 'unknown',
    osVersion: parsed.os.version ? sanitizeString(parsed.os.version, 40) : null,
    deviceType,
  };
}
