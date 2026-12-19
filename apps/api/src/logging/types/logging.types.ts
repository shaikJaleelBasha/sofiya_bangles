export type LogLevel = 'FATAL' | 'ERROR' | 'WARN' | 'INFO' | 'DEBUG' | 'TRACE';

export type LogOutcome = 'success' | 'client_error' | 'server_error' | 'aborted' | 'internal';

export type IpVersion = 'IPv4' | 'IPv6' | 'unknown';

export type AuditAction =
  | 'LOGIN_SUCCESS'
  | 'LOGIN_FAILED'
  | 'LOGOUT'
  | 'TOKEN_REFRESH'
  | 'INVALID_REFRESH_TOKEN'
  | 'PRODUCT_CREATED'
  | 'PRODUCT_UPDATED'
  | 'PRODUCT_DELETED'
  | 'STOCK_ADDED'
  | 'STOCK_UPDATED'
  | 'STOCK_REDUCED'
  | 'SALE_CREATED'
  | 'SALE_CANCELLED'
  | 'SALE_UPDATED'
  | 'ACCESS_DENIED'
  | 'PERMISSION_DENIED'
  | 'UNAUTHORIZED_ACCESS';

export type SecurityEventType =
  | 'LOGIN_FAILED'
  | 'INVALID_REFRESH_TOKEN'
  | 'ACCESS_DENIED'
  | 'PERMISSION_DENIED'
  | 'UNAUTHORIZED_ACCESS'
  | 'UNTRUSTED_PROXY_HEADER'
  | 'LOG_INJECTION_ATTEMPT'
  | 'RATE_LIMIT_EXCEEDED';

export type SecuritySeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type UserRole = 'admin' | 'seller' | 'customer' | 'system' | 'anonymous';

export interface ClientNetworkInfo {
  ip: string | null;
  ipVersion: IpVersion;
  isLoopback: boolean;
  isPrivate: boolean;
  trustedProxyUsed: boolean;
  socketRemoteAddress: string | null;
  forwardedChain: string[];
  untrustedForwardedHeader: boolean;
}

export interface ParsedDeviceInfo {
  raw: string;
  browser: string;
  browserVersion: string | null;
  os: string;
  osVersion: string | null;
  deviceType: string;
}

export interface RequestContext {
  requestId: string;
  traceId?: string;
  spanId?: string;
  userId?: string;
  userRole?: UserRole | string;
  ip?: string | null;
  ipVersion?: IpVersion;
  method?: string;
  endpoint?: string;
  startTimeNs?: bigint;
  device?: ParsedDeviceInfo;
}

export interface SanitizedErrorInfo {
  name: string;
  message: string;
  stack?: string;
  code?: string;
}

export interface ApplicationLogRecord {
  id?: string;
  created_at: string;
  level: LogLevel;
  message: string;
  request_id: string | null;
  trace_id: string | null;
  span_id: string | null;
  environment: string;
  service_name: string;
  app_version: string;
  http_method: string | null;
  endpoint: string | null;
  status_code: number | null;
  status_message: string | null;
  duration_ms: number | null;
  response_size_bytes: number | null;
  outcome: LogOutcome | null;
  ip_address: string | null;
  ip_version: IpVersion | null;
  user_agent: string | null;
  browser: string | null;
  os: string | null;
  device_type: string | null;
  user_id: string | null;
  user_role: string | null;
  module_context: string | null;
  error_name: string | null;
  error_message: string | null;
  error_stack: string | null;
  metadata: Record<string, unknown>;
}

export interface AuditLogRecord {
  id?: string;
  created_at: string;
  actor_id: string | null;
  actor_role: string | null;
  action: AuditAction | string;
  entity_type: string;
  entity_id: string | null;
  request_id: string | null;
  trace_id: string | null;
  ip_address: string | null;
  environment: string;
  service_name: string;
  status: 'success' | 'failure';
  change_set: Record<string, unknown>;
  metadata: Record<string, unknown>;
}

export interface SecurityEventRecord {
  id?: string;
  created_at: string;
  event_type: SecurityEventType | string;
  severity: SecuritySeverity;
  description: string;
  actor_id: string | null;
  actor_role: string | null;
  ip_address: string | null;
  ip_version: IpVersion | null;
  endpoint: string | null;
  http_method: string | null;
  user_agent: string | null;
  request_id: string | null;
  trace_id: string | null;
  environment: string;
  metadata: Record<string, unknown>;
}

export interface LogQueryFilters {
  level?: LogLevel;
  statusCode?: number;
  requestId?: string;
  traceId?: string;
  ipAddress?: string;
  userId?: string;
  endpoint?: string;
  environment?: string;
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}

export interface SecurityEventQueryFilters {
  eventType?: string;
  severity?: SecuritySeverity;
  ipAddress?: string;
  actorId?: string;
  requestId?: string;
  traceId?: string;
  environment?: string;
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}

export interface AuditQueryFilters {
  action?: string;
  entityType?: string;
  entityId?: string;
  actorId?: string;
  requestId?: string;
  traceId?: string;
  environment?: string;
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}
