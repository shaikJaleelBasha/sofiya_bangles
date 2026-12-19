import { AsyncLocalStorage } from 'node:async_hooks';
import type { RequestContext } from '../types/logging.types.js';

export const requestAsyncContext = new AsyncLocalStorage<RequestContext>();

export function runWithRequestContext<T>(context: RequestContext, fn: () => T): T {
  return requestAsyncContext.run(context, fn);
}

export function getRequestContext(): RequestContext | undefined {
  return requestAsyncContext.getStore();
}

export function updateRequestContext(patch: Partial<RequestContext>): void {
  const store = requestAsyncContext.getStore();
  if (store) {
    Object.assign(store, patch);
  }
}
