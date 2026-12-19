import '../setupTestEnv.js';
import assert from 'node:assert/strict';
import type http from 'node:http';
import { describe, it, mock } from 'node:test';
import { dbLogTransport } from '../../src/logging/index.js';
import { gracefulShutdown } from '../../src/server.js';

describe('Graceful Shutdown', () => {
  it('closes HTTP server, flushes log transport queue, and invokes exit handler cleanly', async () => {
    const closeSpy = mock.fn((cb: () => void) => cb());
    const mockServer = { close: closeSpy } as unknown as http.Server;
    const shutdownMock = mock.method(dbLogTransport, 'shutdown', async () => undefined);
    const exitSpy = mock.fn<(code: number) => void>();

    await gracefulShutdown('SIGTERM', 0, mockServer, exitSpy);

    assert.equal(closeSpy.mock.callCount(), 1);
    assert.equal(shutdownMock.mock.callCount(), 1);
    assert.equal(exitSpy.mock.callCount(), 1);
    assert.equal(exitSpy.mock.calls[0].arguments[0], 0);

    shutdownMock.mock.restore();
  });
});
