// OpenTelemetry MUST initialize before Express and database modules load
import './telemetry/otel.js';

import type http from 'node:http';
import { app } from './app.js';
import { env } from './config/env.js';
import { dbLogTransport, loggingService } from './logging/index.js';
import { shutdownTelemetry } from './telemetry/otel.js';

let server: http.Server | null = null;
let isShuttingDown = false;

export async function gracefulShutdown(
  signalOrReason: string,
  exitCode = 0,
  httpServer: http.Server | null = server,
  exitFn: (code: number) => void = (code) => process.exit(code),
): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  loggingService.info({
    moduleContext: 'ServerLifecycle',
    message: `Initiating graceful shutdown (${signalOrReason})`,
    metadata: { exitCode },
  });

  const forceExitTimer = setTimeout(() => {
    loggingService.fatal({
      moduleContext: 'ServerLifecycle',
      message: 'Graceful shutdown timed out; forcing process exit',
    });
    exitFn(1);
  }, 10_000);
  forceExitTimer.unref();

  try {
    if (httpServer) {
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
    }

    await dbLogTransport.shutdown();
    await shutdownTelemetry();
  } catch (err) {
    loggingService.error({
      moduleContext: 'ServerLifecycle',
      message: 'Error encountered during graceful shutdown',
      error: err,
    });
    exitCode = 1;
  } finally {
    clearTimeout(forceExitTimer);
    exitFn(exitCode);
  }
}

export function registerProcessHandlers(
  httpServer: http.Server | null = server,
  exitFn: (code: number) => void = (code) => process.exit(code),
): void {
  process.on('SIGTERM', () => {
    void gracefulShutdown('SIGTERM', 0, httpServer, exitFn);
  });

  process.on('SIGINT', () => {
    void gracefulShutdown('SIGINT', 0, httpServer, exitFn);
  });

  process.on('unhandledRejection', (reason: unknown) => {
    loggingService.fatal({
      moduleContext: 'ProcessFatal',
      message: 'Unhandled promise rejection; shutting down unrecoverable process',
      error: reason,
    });
    void gracefulShutdown('unhandledRejection', 1, httpServer, exitFn);
  });

  process.on('uncaughtException', (err: Error) => {
    loggingService.fatal({
      moduleContext: 'ProcessFatal',
      message: 'Uncaught exception; shutting down unrecoverable process',
      error: err,
    });
    void gracefulShutdown('uncaughtException', 1, httpServer, exitFn);
  });
}

if (env.NODE_ENV !== 'test') {
  server = app.listen(env.API_PORT, () => {
    loggingService.info({
      moduleContext: 'ServerLifecycle',
      message: `${env.SERVICE_NAME} listening on port ${env.API_PORT}`,
      metadata: {
        port: env.API_PORT,
        environment: env.NODE_ENV,
        trustProxy: env.EXPRESS_TRUST_PROXY,
        dbLoggingEnabled: env.resolvedLogDbEnabled,
      },
    });
  });

  registerProcessHandlers(server);
}
