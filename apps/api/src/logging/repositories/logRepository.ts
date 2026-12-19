import { getSupabaseAdminClient } from '../../config/supabase.js';
import type {
  ApplicationLogRecord,
  AuditLogRecord,
  AuditQueryFilters,
  LogQueryFilters,
  PaginatedResult,
  SecurityEventQueryFilters,
  SecurityEventRecord,
} from '../types/logging.types.js';

export interface LogPersistenceAdapter {
  insertApplicationLogs(records: ApplicationLogRecord[]): Promise<void>;
  insertAuditLogs(records: AuditLogRecord[]): Promise<void>;
  insertSecurityEvents(records: SecurityEventRecord[]): Promise<void>;
  queryApplicationLogs(filters: LogQueryFilters): Promise<PaginatedResult<ApplicationLogRecord>>;
  queryErrorLogs(filters: LogQueryFilters): Promise<PaginatedResult<ApplicationLogRecord>>;
  queryAuditLogs(filters: AuditQueryFilters): Promise<PaginatedResult<AuditLogRecord>>;
  querySecurityEvents(filters: SecurityEventQueryFilters): Promise<PaginatedResult<SecurityEventRecord>>;
}

function emptyPaginatedResult<T>(page: number, pageSize: number): PaginatedResult<T> {
  return { items: [], page, pageSize, total: 0 };
}

class SupabaseLogPersistenceAdapter implements LogPersistenceAdapter {
  async insertApplicationLogs(records: ApplicationLogRecord[]): Promise<void> {
    if (records.length === 0) return;
    const client = getSupabaseAdminClient();
    if (!client) {
      throw new Error('Supabase admin client is not configured for log persistence');
    }

    const { error } = await client.from('application_logs').insert(records);
    if (error) {
      throw new Error(`Failed to insert application_logs: ${error.message}`);
    }
  }

  async insertAuditLogs(records: AuditLogRecord[]): Promise<void> {
    if (records.length === 0) return;
    const client = getSupabaseAdminClient();
    if (!client) {
      throw new Error('Supabase admin client is not configured for audit persistence');
    }

    const { error } = await client.from('audit_logs').insert(records);
    if (error) {
      throw new Error(`Failed to insert audit_logs: ${error.message}`);
    }
  }

  async insertSecurityEvents(records: SecurityEventRecord[]): Promise<void> {
    if (records.length === 0) return;
    const client = getSupabaseAdminClient();
    if (!client) {
      throw new Error('Supabase admin client is not configured for security event persistence');
    }

    const { error } = await client.from('security_events').insert(records);
    if (error) {
      throw new Error(`Failed to insert security_events: ${error.message}`);
    }
  }

  async queryApplicationLogs(filters: LogQueryFilters): Promise<PaginatedResult<ApplicationLogRecord>> {
    const client = getSupabaseAdminClient();
    if (!client) {
      return emptyPaginatedResult(filters.page, filters.pageSize);
    }

    const fromOffset = (filters.page - 1) * filters.pageSize;
    const toOffset = fromOffset + filters.pageSize - 1;

    let query = client
      .from('application_logs')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(fromOffset, toOffset);

    if (filters.level) query = query.eq('level', filters.level);
    if (filters.statusCode !== undefined) query = query.eq('status_code', filters.statusCode);
    if (filters.requestId) query = query.eq('request_id', filters.requestId);
    if (filters.traceId) query = query.eq('trace_id', filters.traceId);
    if (filters.ipAddress) query = query.eq('ip_address', filters.ipAddress);
    if (filters.userId) query = query.eq('user_id', filters.userId);
    if (filters.endpoint) query = query.ilike('endpoint', `%${filters.endpoint}%`);
    if (filters.environment) query = query.eq('environment', filters.environment);
    if (filters.from) query = query.gte('created_at', filters.from);
    if (filters.to) query = query.lte('created_at', filters.to);

    const { data, error, count } = await query;
    if (error) {
      throw new Error(`Failed to query application_logs: ${error.message}`);
    }

    return {
      items: (data ?? []) as ApplicationLogRecord[],
      page: filters.page,
      pageSize: filters.pageSize,
      total: count ?? 0,
    };
  }

  async queryErrorLogs(filters: LogQueryFilters): Promise<PaginatedResult<ApplicationLogRecord>> {
    const client = getSupabaseAdminClient();
    if (!client) {
      return emptyPaginatedResult(filters.page, filters.pageSize);
    }

    const fromOffset = (filters.page - 1) * filters.pageSize;
    const toOffset = fromOffset + filters.pageSize - 1;

    let query = client
      .from('application_logs')
      .select('*', { count: 'exact' })
      .in('level', ['FATAL', 'ERROR'])
      .order('created_at', { ascending: false })
      .range(fromOffset, toOffset);

    if (filters.statusCode !== undefined) query = query.eq('status_code', filters.statusCode);
    if (filters.requestId) query = query.eq('request_id', filters.requestId);
    if (filters.traceId) query = query.eq('trace_id', filters.traceId);
    if (filters.ipAddress) query = query.eq('ip_address', filters.ipAddress);
    if (filters.userId) query = query.eq('user_id', filters.userId);
    if (filters.endpoint) query = query.ilike('endpoint', `%${filters.endpoint}%`);
    if (filters.environment) query = query.eq('environment', filters.environment);
    if (filters.from) query = query.gte('created_at', filters.from);
    if (filters.to) query = query.lte('created_at', filters.to);

    const { data, error, count } = await query;
    if (error) {
      throw new Error(`Failed to query error logs: ${error.message}`);
    }

    return {
      items: (data ?? []) as ApplicationLogRecord[],
      page: filters.page,
      pageSize: filters.pageSize,
      total: count ?? 0,
    };
  }

  async queryAuditLogs(filters: AuditQueryFilters): Promise<PaginatedResult<AuditLogRecord>> {
    const client = getSupabaseAdminClient();
    if (!client) {
      return emptyPaginatedResult(filters.page, filters.pageSize);
    }

    const fromOffset = (filters.page - 1) * filters.pageSize;
    const toOffset = fromOffset + filters.pageSize - 1;

    let query = client
      .from('audit_logs')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(fromOffset, toOffset);

    if (filters.action) query = query.eq('action', filters.action);
    if (filters.entityType) query = query.eq('entity_type', filters.entityType);
    if (filters.entityId) query = query.eq('entity_id', filters.entityId);
    if (filters.actorId) query = query.eq('actor_id', filters.actorId);
    if (filters.requestId) query = query.eq('request_id', filters.requestId);
    if (filters.traceId) query = query.eq('trace_id', filters.traceId);
    if (filters.environment) query = query.eq('environment', filters.environment);
    if (filters.from) query = query.gte('created_at', filters.from);
    if (filters.to) query = query.lte('created_at', filters.to);

    const { data, error, count } = await query;
    if (error) {
      throw new Error(`Failed to query audit_logs: ${error.message}`);
    }

    return {
      items: (data ?? []) as AuditLogRecord[],
      page: filters.page,
      pageSize: filters.pageSize,
      total: count ?? 0,
    };
  }

  async querySecurityEvents(
    filters: SecurityEventQueryFilters,
  ): Promise<PaginatedResult<SecurityEventRecord>> {
    const client = getSupabaseAdminClient();
    if (!client) {
      return emptyPaginatedResult(filters.page, filters.pageSize);
    }

    const fromOffset = (filters.page - 1) * filters.pageSize;
    const toOffset = fromOffset + filters.pageSize - 1;

    let query = client
      .from('security_events')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(fromOffset, toOffset);

    if (filters.eventType) query = query.eq('event_type', filters.eventType);
    if (filters.severity) query = query.eq('severity', filters.severity);
    if (filters.ipAddress) query = query.eq('ip_address', filters.ipAddress);
    if (filters.actorId) query = query.eq('actor_id', filters.actorId);
    if (filters.requestId) query = query.eq('request_id', filters.requestId);
    if (filters.traceId) query = query.eq('trace_id', filters.traceId);
    if (filters.environment) query = query.eq('environment', filters.environment);
    if (filters.from) query = query.gte('created_at', filters.from);
    if (filters.to) query = query.lte('created_at', filters.to);

    const { data, error, count } = await query;
    if (error) {
      throw new Error(`Failed to query security_events: ${error.message}`);
    }

    return {
      items: (data ?? []) as SecurityEventRecord[],
      page: filters.page,
      pageSize: filters.pageSize,
      total: count ?? 0,
    };
  }
}

const defaultAdapter = new SupabaseLogPersistenceAdapter();
let activeAdapter: LogPersistenceAdapter = defaultAdapter;

export function getLogPersistenceAdapter(): LogPersistenceAdapter {
  return activeAdapter;
}

export function setLogPersistenceAdapter(adapter: LogPersistenceAdapter | null): void {
  activeAdapter = adapter ?? defaultAdapter;
}
